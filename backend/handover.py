"""5G NTN Multi-Satellite Handover Simulator (3GPP Rel-17/18 A3, Elevation CHO, Ephemeris CHO)."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any

from sgp4 import omm
from sgp4.api import Satrec, jday

from celestrak_live import _eci_to_ecef, _gstime, _look_angles, get_handover_pool
from ntn_physics import compute_link_budget


def _build_visibility_matrix(
    sats: list[dict[str, Any]],
    scenario: dict[str, Any],
    horizon_min: int,
    step_sec: int,
) -> tuple[list[int], list[str], dict[int, list[dict[str, Any]]]]:
    """Propagate all candidate satellites over horizon_min and compute elevation + DL SNR at each step."""
    now = datetime.now(timezone.utc)
    ue_lat = float(scenario.get("ue_lat", 28.61))
    ue_lon = float(scenario.get("ue_lon", 77.21))
    min_el = float(scenario.get("min_elevation_deg", 10.0))

    sat_records = []
    for sat in sats:
        gp = sat.get("gp")
        if not gp:
            continue
        satrec = Satrec()
        omm.initialize(satrec, gp)
        sat_records.append((sat, satrec))

    total_sec = horizon_min * 60
    t_steps = list(range(0, total_sec + 1, step_sec))
    utc_labels: list[str] = []
    matrix: dict[int, list[dict[str, Any]]] = {idx: [] for idx in range(len(t_steps))}

    for idx, t_s in enumerate(t_steps):
        dt = now + timedelta(seconds=t_s)
        utc_labels.append(dt.strftime("%H:%M"))
        jd, fr = jday(dt.year, dt.month, dt.day, dt.hour, dt.minute, dt.second + dt.microsecond * 1e-6)
        gmst_rad = _gstime(jd + fr)

        for sat, satrec in sat_records:
            err, r_eci, v_eci = satrec.sgp4(jd, fr)
            if err != 0:
                continue
            r_ecef, v_ecef = _eci_to_ecef(tuple(r_eci), tuple(v_eci), gmst_rad)
            look = _look_angles(r_ecef, v_ecef, ue_lat, ue_lon)
            el = look["elevation_deg"]

            dl_snr_db = -99.0
            dl_margin_db = -99.0
            rtt_ms = 0.0
            rf_ok = False
            if el >= max(1.0, min_el - 2.0):
                eval_res = compute_link_budget({
                    **scenario,
                    "orbit_type": sat["orbit_type"],
                    "altitude_km": sat["altitude_km"],
                    "elevation_deg": el,
                })
                dl_snr_db = eval_res["downlink"]["snr_db"]
                dl_margin_db = eval_res["downlink"]["margin_db"]
                rtt_ms = eval_res["timing_and_doppler"]["rtt_ms"]
                rf_ok = dl_margin_db >= 0.0

            matrix[idx].append({
                "norad_id": sat["norad_id"],
                "name": sat["name"],
                "orbit_type": sat["orbit_type"],
                "elevation_deg": el,
                "azimuth_deg": look["azimuth_deg"],
                "slant_range_km": look["slant_range_km"],
                "dl_snr_db": round(dl_snr_db, 2),
                "dl_margin_db": round(dl_margin_db, 2),
                "rtt_ms": round(rtt_ms, 2),
                "geom_visible": el >= min_el,
                "rf_ok": rf_ok,
                "visible": (el >= min_el) and (dl_margin_db >= -1.5),
            })

    return t_steps, utc_labels, matrix


def _remaining_visibility_steps(
    matrix: dict[int, list[dict[str, Any]]],
    start_idx: int,
    norad_id: int,
) -> int:
    """Count consecutive steps from start_idx onward where norad_id remains visible."""
    count = 0
    for idx in range(start_idx, len(matrix)):
        entry = next((s for s in matrix[idx] if s["norad_id"] == norad_id), None)
        if not entry or not entry["visible"]:
            break
        count += 1
    return count


def _run_policy(
    t_steps: list[int],
    utc_labels: list[str],
    matrix: dict[int, list[dict[str, Any]]],
    mode: str,
    step_sec: int,
    hysteresis_db: float,
    ttt_sec: int,
    elev_threshold_deg: float,
    elev_margin_deg: float,
    ephemeris_lead_sec: int,
    ping_pong_window_sec: int = 90,
) -> dict[str, Any]:
    """Execute a single handover trigger policy over the precomputed SGP4 visibility matrix."""
    serving_id: int | None = None
    prev_serving_id: int | None = None
    last_ho_time: int | None = None
    ttt_cand_id: int | None = None
    ttt_accum_sec = 0

    events: list[dict[str, Any]] = []
    timeline: list[dict[str, Any]] = []
    dwell_times: list[int] = []
    current_dwell_sec = 0
    handovers = 0
    ping_pongs = 0
    coverage_gap_sec = 0
    total_interruption_ms = 0.0

    lead_steps = max(1, round(ephemeris_lead_sec / step_sec))

    for idx, t_s in enumerate(t_steps):
        all_sats = matrix[idx]
        visible_sats = [s for s in all_sats if s["visible"]]
        serving = next((s for s in visible_sats if s["norad_id"] == serving_id), None) if serving_id else None

        if serving_id is not None and serving is None:
            # Serving satellite dropped below min_elevation_deg
            dwell_times.append(current_dwell_sec)
            current_dwell_sec = 0
            old_sat = next((s for s in all_sats if s["norad_id"] == serving_id), None)
            old_name = old_sat["name"] if old_sat else str(serving_id)

            if visible_sats:
                best = max(visible_sats, key=lambda s: (s["dl_snr_db"], s["elevation_deg"]))
                interruption = round((old_sat["rtt_ms"] if old_sat else 20.0) + 95.0, 1)
                total_interruption_ms += interruption
                handovers += 1
                if prev_serving_id == best["norad_id"] and last_ho_time is not None and (t_s - last_ho_time) <= ping_pong_window_sec:
                    ping_pongs += 1
                events.append({
                    "t_sec": t_s,
                    "utc": utc_labels[idx],
                    "from_sat": old_name,
                    "to_sat": best["name"],
                    "from_el_deg": old_sat["elevation_deg"] if old_sat else 0.0,
                    "to_el_deg": best["elevation_deg"],
                    "snr_delta_db": round(best["dl_snr_db"] - (old_sat["dl_snr_db"] if old_sat else -20.0), 2),
                    "interruption_ms": interruption,
                    "reason": "Forced HO: serving dropped below min elevation mask",
                    "type": "forced",
                })
                prev_serving_id = serving_id
                serving_id = best["norad_id"]
                serving = best
                last_ho_time = t_s
                ttt_cand_id = None
                ttt_accum_sec = 0
            else:
                events.append({
                    "t_sec": t_s,
                    "utc": utc_labels[idx],
                    "from_sat": old_name,
                    "to_sat": "NONE (Outage)",
                    "from_el_deg": old_sat["elevation_deg"] if old_sat else 0.0,
                    "to_el_deg": 0.0,
                    "snr_delta_db": 0.0,
                    "interruption_ms": 0.0,
                    "reason": "Coverage gap: no candidate satellite above mask",
                    "type": "outage",
                })
                prev_serving_id = serving_id
                serving_id = None
                ttt_cand_id = None
                ttt_accum_sec = 0

        elif serving_id is None:
            if visible_sats:
                if mode == "ephemeris_cho":
                    best = max(visible_sats, key=lambda s: (_remaining_visibility_steps(matrix, idx, s["norad_id"]), s["elevation_deg"]))
                elif mode == "elevation_cho":
                    best = max(visible_sats, key=lambda s: s["elevation_deg"])
                else:
                    best = max(visible_sats, key=lambda s: s["dl_snr_db"])
                serving_id = best["norad_id"]
                serving = best
                current_dwell_sec = 0
                events.append({
                    "t_sec": t_s,
                    "utc": utc_labels[idx],
                    "from_sat": "NONE",
                    "to_sat": best["name"],
                    "from_el_deg": 0.0,
                    "to_el_deg": best["elevation_deg"],
                    "snr_delta_db": 0.0,
                    "interruption_ms": 0.0,
                    "reason": "Initial UE attach",
                    "type": "attach",
                })

        else:
            # Serving is visible — evaluate trigger policy
            candidates = [s for s in visible_sats if s["norad_id"] != serving_id]
            chosen: dict[str, Any] | None = None
            reason = ""

            if candidates:
                if mode == "a3_measurement":
                    best_cand = max(candidates, key=lambda s: s["dl_snr_db"])
                    delta_db = best_cand["dl_snr_db"] - serving["dl_snr_db"]
                    if delta_db >= hysteresis_db:
                        if ttt_cand_id == best_cand["norad_id"]:
                            ttt_accum_sec += step_sec
                        else:
                            ttt_cand_id = best_cand["norad_id"]
                            ttt_accum_sec = step_sec
                        if ttt_accum_sec >= ttt_sec:
                            chosen = best_cand
                            reason = f"A3: +{delta_db:.1f} dB >= {hysteresis_db:.1f} dB for {ttt_sec}s"
                    else:
                        ttt_cand_id = None
                        ttt_accum_sec = 0

                elif mode == "elevation_cho":
                    if serving["elevation_deg"] < elev_threshold_deg:
                        eligible = [
                            s for s in candidates
                            if s["elevation_deg"] >= serving["elevation_deg"] + elev_margin_deg
                        ]
                        if eligible:
                            chosen = max(eligible, key=lambda s: s["elevation_deg"])
                            reason = (
                                f"Elev CHO: serving {serving['elevation_deg']:.1f}° < {elev_threshold_deg:.1f}°, "
                                f"target {chosen['elevation_deg']:.1f}°"
                            )

                elif mode == "ephemeris_cho":
                    rem_steps = _remaining_visibility_steps(matrix, idx, serving_id)
                    if rem_steps <= lead_steps:
                        chosen = max(
                            candidates,
                            key=lambda s: (_remaining_visibility_steps(matrix, idx, s["norad_id"]), s["elevation_deg"]),
                        )
                        cand_rem_min = round(_remaining_visibility_steps(matrix, idx, chosen["norad_id"]) * step_sec / 60.0, 1)
                        reason = f"Ephemeris CHO: serving sets in <={rem_steps * step_sec}s, target {cand_rem_min} min view"

            if chosen is not None:
                dwell_times.append(current_dwell_sec)
                current_dwell_sec = 0
                is_cho = mode in ("elevation_cho", "ephemeris_cho")
                interruption = round((serving["rtt_ms"] * 0.5 + 25.0) if is_cho else (serving["rtt_ms"] + 45.0), 1)
                total_interruption_ms += interruption
                handovers += 1
                if prev_serving_id == chosen["norad_id"] and last_ho_time is not None and (t_s - last_ho_time) <= ping_pong_window_sec:
                    ping_pongs += 1
                events.append({
                    "t_sec": t_s,
                    "utc": utc_labels[idx],
                    "from_sat": serving["name"],
                    "to_sat": chosen["name"],
                    "from_el_deg": serving["elevation_deg"],
                    "to_el_deg": chosen["elevation_deg"],
                    "snr_delta_db": round(chosen["dl_snr_db"] - serving["dl_snr_db"], 2),
                    "interruption_ms": interruption,
                    "reason": reason,
                    "type": "cho" if is_cho else "a3",
                })
                prev_serving_id = serving_id
                serving_id = chosen["norad_id"]
                serving = chosen
                last_ho_time = t_s
                ttt_cand_id = None
                ttt_accum_sec = 0

        if serving is not None:
            current_dwell_sec += step_sec
        else:
            coverage_gap_sec += step_sec

        best_alt = max(
            (s for s in visible_sats if s["norad_id"] != serving_id),
            key=lambda s: s["elevation_deg"],
            default=None,
        )
        sats_in_sky = [
            {
                "norad_id": s["norad_id"],
                "name": s["name"],
                "el": s["elevation_deg"],
                "az": s.get("azimuth_deg", 0.0),
                "snr": s["dl_snr_db"],
                "visible": s["visible"],
                "serving": s["norad_id"] == serving_id,
            }
            for s in all_sats
            if s["elevation_deg"] > 0.0
        ]
        step_event = next((e for e in reversed(events) if e["t_sec"] == t_s and e["type"] != "attach"), None)
        timeline.append({
            "t_sec": t_s,
            "t_min": round(t_s / 60.0, 1),
            "utc": utc_labels[idx],
            "serving_id": serving_id,
            "serving_name": serving["name"] if serving else "NONE",
            "serving_el_deg": serving["elevation_deg"] if serving else 0.0,
            "serving_snr_db": serving["dl_snr_db"] if serving else -25.0,
            "best_cand_name": best_alt["name"] if best_alt else "NONE",
            "best_cand_el_deg": best_alt["elevation_deg"] if best_alt else 0.0,
            "visible_count": len(visible_sats),
            "sats_in_sky": sats_in_sky,
            "handover_event": step_event,
        })

    if current_dwell_sec > 0:
        dwell_times.append(current_dwell_sec)

    horizon_hr = max(1e-6, (t_steps[-1] if t_steps else 3600) / 3600.0)
    avg_dwell_sec = round(sum(dwell_times) / len(dwell_times), 1) if dwell_times else 0.0

    return {
        "mode": mode,
        "summary": {
            "total_handovers": handovers,
            "handover_rate_per_hr": round(handovers / horizon_hr, 2),
            "avg_dwell_sec": avg_dwell_sec,
            "ping_pong_count": ping_pongs,
            "total_interruption_ms": round(total_interruption_ms, 1),
            "coverage_gap_sec": coverage_gap_sec,
            "availability_pct": round(100.0 * (1.0 - coverage_gap_sec / max(1, len(t_steps) * step_sec)), 2),
        },
        "events": events,
        "timeline": timeline,
    }


def _diagnose_handover(
    active_result: dict[str, Any],
    comparison: list[dict[str, Any]],
    orbit_scope: str,
    min_el: float,
    hysteresis_db: float,
    ttt_sec: int,
) -> list[dict[str, str]]:
    """Generate actionable Handover Advisor warnings and fixes."""
    s = active_result["summary"]
    findings: list[dict[str, str]] = []

    if s["ping_pong_count"] > 0:
        findings.append({
            "severity": "error",
            "issue": f"Ping-pong handovers detected ({s['ping_pong_count']} rapid back-and-forth switches)",
            "cause": f"Hysteresis ({hysteresis_db} dB) or TTT ({ttt_sec} s) is too small for fluctuating link margins.",
            "fix": "Increase Hysteresis to >= 3.0 dB, increase TTT to >= 45 s, or switch to Ephemeris CHO.",
        })

    if s["coverage_gap_sec"] > 0:
        gap_min = round(s["coverage_gap_sec"] / 60.0, 1)
        findings.append({
            "severity": "warning",
            "issue": f"Coverage gap of {gap_min} min ({s['availability_pct']}% availability)",
            "cause": f"Fewer live {orbit_scope} satellites in the CelesTrak sample are simultaneously above {min_el}° elevation.",
            "fix": f"Lower min elevation mask below {min_el}° (e.g. 10°) or switch orbit scope to ALL / MEO / GEO.",
        })

    if s["handover_rate_per_hr"] >= 6.0:
        ephem = next((c for c in comparison if c["mode"] == "ephemeris_cho"), None)
        ephem_note = (
            f" Ephemeris CHO cuts interruption to {ephem['total_interruption_ms']} ms."
            if ephem and ephem["total_interruption_ms"] < s["total_interruption_ms"]
            else ""
        )
        findings.append({
            "severity": "warning",
            "issue": f"High LEO handover rate ({s['handover_rate_per_hr']} HOs/hr, avg dwell {round(s['avg_dwell_sec'] / 60, 1)} min)",
            "cause": "Fast orbital velocity (~7.5 km/s) causes frequent cell/beam changes in LEO.",
            "fix": f"Use 3GPP Rel-17 Ephemeris/Elevation CHO to pre-configure target cells and cut signaling delay.{ephem_note}",
        })

    if not findings:
        findings.append({
            "severity": "ok",
            "issue": f"Stable mobility profile ({s['total_handovers']} HOs, {s['availability_pct']}% availability, 0 ping-pongs)",
            "cause": "Current handover thresholds and elevation mask maintain clean satellite transitions.",
            "fix": "No mobility changes needed.",
        })

    return findings


def simulate_live_handover(
    scenario: dict[str, Any],
    trigger_mode: str = "a3_measurement",
    orbit_scope: str = "SAME",
    horizon_min: int = 90,
    step_sec: int = 30,
    hysteresis_db: float = 2.0,
    ttt_sec: int = 30,
    elev_threshold_deg: float = 15.0,
    elev_margin_deg: float = 5.0,
    ephemeris_lead_sec: int = 60,
) -> dict[str, Any]:
    """Run multi-satellite SGP4 handover simulation across live CelesTrak satellites."""
    ue_lat = float(scenario.get("ue_lat", 28.61))
    ue_lon = float(scenario.get("ue_lon", 77.21))
    target_orbit = scenario.get("orbit_type", "LEO") if orbit_scope == "SAME" else orbit_scope
    if target_orbit not in ("LEO", "MEO", "GEO", "ALL"):
        target_orbit = "LEO"
    pool = get_handover_pool(orbit_scope=target_orbit, ue_lat=ue_lat, ue_lon=ue_lon)
    if target_orbit in ("LEO", "MEO", "GEO"):
        pool = [s for s in pool if s["orbit_type"] == target_orbit] or pool

    t_steps, utc_labels, matrix = _build_visibility_matrix(pool, scenario, horizon_min, step_sec)

    modes = ["a3_measurement", "elevation_cho", "ephemeris_cho"]
    results_by_mode: dict[str, dict[str, Any]] = {}
    for m in modes:
        results_by_mode[m] = _run_policy(
            t_steps=t_steps,
            utc_labels=utc_labels,
            matrix=matrix,
            mode=m,
            step_sec=step_sec,
            hysteresis_db=hysteresis_db,
            ttt_sec=ttt_sec,
            elev_threshold_deg=elev_threshold_deg,
            elev_margin_deg=elev_margin_deg,
            ephemeris_lead_sec=ephemeris_lead_sec,
        )

    active = results_by_mode.get(trigger_mode, results_by_mode["a3_measurement"])
    comparison = [
        {"mode": m, **results_by_mode[m]["summary"]}
        for m in modes
    ]
    advisor = _diagnose_handover(
        active_result=active,
        comparison=comparison,
        orbit_scope=target_orbit,
        min_el=float(scenario.get("min_elevation_deg", 10.0)),
        hysteresis_db=hysteresis_db,
        ttt_sec=ttt_sec,
    )

    return {
        "source": "CelesTrak GP + SGP4 Multi-Satellite",
        "orbit_scope": target_orbit,
        "candidate_pool_size": len(pool),
        "horizon_min": horizon_min,
        "step_sec": step_sec,
        "active_mode": trigger_mode,
        "summary": active["summary"],
        "events": active["events"],
        "timeline": active["timeline"],
        "comparison": comparison,
        "advisor": advisor,
    }

