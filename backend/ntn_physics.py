"""3GPP TR 38.811 / TR 38.821 and ITU-R P.618 / P.676 RF physics engine for 5G NTN."""

from __future__ import annotations

import math
from typing import Any

import numpy as np

from presets import ENVIRONMENT_PRESETS, REFERENCE_CASES_3GPP, UE_PRESETS

EARTH_RADIUS_KM = 6371.0
GM_KM3_S2 = 398600.4418
SPEED_OF_LIGHT_KM_S = 299792.458
BOLTZMANN_DBW_K_HZ = -228.6

# 3GPP NR MCS spectral efficiency breakpoints (SINR dB -> modulation, code rate, eff bps/Hz)
MCS_TABLE = [
    (-6.0, "QPSK", 0.15, 0),
    (-3.0, "QPSK", 0.30, 2),
    (0.0, "QPSK", 0.60, 5),
    (3.0, "QPSK", 1.15, 8),
    (6.0, "16QAM", 1.75, 11),
    (9.5, "16QAM", 2.40, 15),
    (12.5, "64QAM", 3.30, 19),
    (16.0, "64QAM", 4.30, 23),
    (19.5, "256QAM", 5.20, 26),
    (23.0, "256QAM", 6.20, 28),
]


def compute_geometry(altitude_km: float, elevation_deg: float, beamwidth_deg: float = 4.4) -> dict[str, float]:
    """Compute NTN slant range, nadir/central angle, footprint radius, velocity, and orbital period."""
    el_rad = math.radians(max(1.0, min(90.0, elevation_deg)))
    r_sat = EARTH_RADIUS_KM + altitude_km

    # Slant range (law of cosines solved for d)
    slant_range_km = math.sqrt((EARTH_RADIUS_KM * math.sin(el_rad)) ** 2 + altitude_km ** 2 + 2 * EARTH_RADIUS_KM * altitude_km) - EARTH_RADIUS_KM * math.sin(el_rad)

    # Nadir angle and Earth central angle
    sin_nadir = min(1.0, (EARTH_RADIUS_KM / r_sat) * math.cos(el_rad))
    nadir_deg = math.degrees(math.asin(sin_nadir))
    central_angle_rad = math.pi / 2.0 - el_rad - math.radians(nadir_deg)
    footprint_radius_km = EARTH_RADIUS_KM * central_angle_rad

    # Spot beam diameter on ground (approx at sub-satellite / elevation)
    beam_footprint_km = 2.0 * slant_range_km * math.tan(math.radians(beamwidth_deg / 2.0)) / max(0.2, math.sin(el_rad))

    orbital_velocity_km_s = math.sqrt(GM_KM3_S2 / r_sat)
    orbital_period_min = (2.0 * math.pi * math.sqrt((r_sat ** 3) / GM_KM3_S2)) / 60.0

    return {
        "slant_range_km": round(slant_range_km, 2),
        "nadir_angle_deg": round(nadir_deg, 2),
        "central_angle_deg": round(math.degrees(central_angle_rad), 2),
        "coverage_radius_km": round(footprint_radius_km, 1),
        "beam_diameter_km": round(beam_footprint_km, 1),
        "orbital_velocity_km_s": round(orbital_velocity_km_s, 3),
        "orbital_period_min": round(orbital_period_min, 2),
    }


def compute_atmospheric_and_rain_loss(freq_ghz: float, elevation_deg: float, rain_rate_mm_hr: float) -> dict[str, float]:
    """Estimate ITU-R P.676 gaseous absorption and ITU-R P.618 rain attenuation."""
    sin_el = math.sin(math.radians(max(5.0, elevation_deg)))

    # ITU-R P.676 simplified zenith gaseous attenuation (dB) scaled by cosecant(el)
    if freq_ghz < 4.0:
        zenith_gas_db = 0.035 + 0.005 * freq_ghz
    elif freq_ghz < 15.0:
        zenith_gas_db = 0.06 + 0.015 * (freq_ghz - 4.0)
    else:
        # Ka-band near 20-30 GHz water vapor absorption
        zenith_gas_db = 0.22 + 0.045 * max(0.0, freq_ghz - 15.0)
    gas_loss_db = zenith_gas_db / sin_el

    # ITU-R P.618 simplified rain attenuation: gamma_R = k * R^alpha * L_eff
    if rain_rate_mm_hr <= 0.0:
        rain_loss_db = 0.0
    else:
        if freq_ghz < 5.0:
            k, alpha = 0.00015 * (freq_ghz ** 1.4), 0.92
        elif freq_ghz < 15.0:
            k, alpha = 0.018 * ((freq_ghz / 12.0) ** 1.8), 1.15
        else:
            k, alpha = 0.075 * ((freq_ghz / 20.0) ** 1.65), 1.08
        gamma_r = k * (rain_rate_mm_hr ** alpha)
        rain_height_km = 3.5
        slant_rain_km = min(22.0, rain_height_km / sin_el)
        rain_loss_db = gamma_r * slant_rain_km

    return {
        "gaseous_loss_db": round(gas_loss_db, 2),
        "rain_loss_db": round(rain_loss_db, 2),
    }


def _select_mcs(sinr_db: float) -> dict[str, Any]:
    """Map SINR (dB) to 3GPP NR modulation, spectral efficiency, and MCS index."""
    selected = MCS_TABLE[0]
    for row in MCS_TABLE:
        if sinr_db >= row[0]:
            selected = row
        else:
            break
    if sinr_db < MCS_TABLE[0][0]:
        return {"modulation": "Below QPSK", "spectral_eff_bps_hz": 0.08, "mcs_index": 0}
    return {
        "modulation": selected[1],
        "spectral_eff_bps_hz": selected[2],
        "mcs_index": selected[3],
    }


def compute_link_budget(params: dict[str, Any]) -> dict[str, Any]:
    """Compute complete DL and UL 5G NTN link budgets, NR channel margins, timing, and Doppler."""
    altitude_km = float(params.get("altitude_km", 600.0))
    elevation_deg = float(params.get("elevation_deg", 30.0))
    freq_ghz = float(params.get("freq_ghz", 2.0))
    bandwidth_mhz = float(params.get("bandwidth_mhz", 30.0))
    scs_khz = int(params.get("scs_khz", 15))
    sat_eirp_dbw = float(params.get("sat_eirp_dbw", 48.8))
    sat_gt_db_k = float(params.get("sat_gt_db_k", 1.1))
    beamwidth_deg = float(params.get("beamwidth_deg", 4.4))
    payload_type = str(params.get("payload_type", "transparent"))

    ue = UE_PRESETS.get(params.get("ue_preset", "handheld"), UE_PRESETS["handheld"])
    env = ENVIRONMENT_PRESETS.get(params.get("env_preset", "rural_los"), ENVIRONMENT_PRESETS["rural_los"])

    ue_tx_dbm = float(params.get("ue_tx_power_dbm", ue["tx_power_dbm"]))
    ue_gain_dbi = float(params.get("ue_ant_gain_dbi", ue["ant_gain_dbi"]))
    ue_nf_db = float(params.get("ue_noise_figure_db", ue["noise_figure_db"]))
    ue_temp_k = float(ue["ant_temp_k"])

    rain_rate = float(params.get("rain_rate_mm_hr", env["rain_rate_mm_hr"]))
    clutter_loss_db = float(params.get("clutter_loss_db", env["clutter_loss_db"]))
    shadow_margin_db = float(params.get("shadow_margin_db", env["shadow_margin_db"]))
    scintillation_db = float(env["scintillation_db"])
    pol_loss_db = 0.2 if freq_ghz < 6.0 else 0.5
    pointing_loss_db = 0.3 if ue_gain_dbi < 10 else 0.8
    impl_margin_db = 1.5
    interference_margin_db = float(params.get("interference_margin_db", 1.0))

    geom = compute_geometry(altitude_km, elevation_deg, beamwidth_deg)
    slant_km = geom["slant_range_km"]

    # Free-space path loss (dB)
    freq_mhz = freq_ghz * 1000.0
    fspl_db = 32.45 + 20.0 * math.log10(freq_mhz) + 20.0 * math.log10(slant_km)

    atm = compute_atmospheric_and_rain_loss(freq_ghz, elevation_deg, rain_rate)
    total_prop_loss_db = (
        fspl_db
        + atm["gaseous_loss_db"]
        + atm["rain_loss_db"]
        + scintillation_db
        + clutter_loss_db
        + shadow_margin_db
        + pol_loss_db
        + pointing_loss_db
    )

    bw_hz = bandwidth_mhz * 1e6
    bw_dbhz = 10.0 * math.log10(bw_hz)

    # --- DOWNLINK (Satellite -> UE) ---
    # Effective UE G/T (dB/K): G_rx - 10*log10(T_ant + 290*(10^(NF/10)-1))
    t_sys_ue = ue_temp_k + 290.0 * (10.0 ** (ue_nf_db / 10.0) - 1.0)
    ue_gt_db_k = ue_gain_dbi - 10.0 * math.log10(t_sys_ue)

    dl_rx_power_dbw = sat_eirp_dbw - total_prop_loss_db + ue_gain_dbi
    dl_cn0_dbhz = sat_eirp_dbw - total_prop_loss_db + ue_gt_db_k - BOLTZMANN_DBW_K_HZ
    dl_snr_db = dl_cn0_dbhz - bw_dbhz - impl_margin_db
    dl_sinr_db = dl_snr_db - interference_margin_db
    dl_req_sinr_db = -3.0  # minimum QPSK 5G NR target
    dl_margin_db = dl_sinr_db - dl_req_sinr_db
    dl_mapl_db = sat_eirp_dbw + ue_gt_db_k - BOLTZMANN_DBW_K_HZ - bw_dbhz - impl_margin_db - interference_margin_db - dl_req_sinr_db

    # --- UPLINK (UE -> Satellite) ---
    ue_tx_dbw = ue_tx_dbm - 30.0
    ue_eirp_dbw = ue_tx_dbw + ue_gain_dbi
    # Uplink typically uses narrower active RB allocation (e.g. 20% of DL BW or min 1.08 MHz)
    ul_bw_mhz = max(0.36, min(bandwidth_mhz, bandwidth_mhz * 0.25))
    ul_bw_dbhz = 10.0 * math.log10(ul_bw_mhz * 1e6)

    ul_rx_power_dbw = ue_eirp_dbw - total_prop_loss_db + sat_gt_db_k
    ul_cn0_dbhz = ue_eirp_dbw - total_prop_loss_db + sat_gt_db_k - BOLTZMANN_DBW_K_HZ
    ul_snr_db = ul_cn0_dbhz - ul_bw_dbhz - impl_margin_db
    ul_sinr_db = ul_snr_db - interference_margin_db
    ul_req_sinr_db = -4.0  # PUSCH/PUCCH target with coding
    ul_margin_db = ul_sinr_db - ul_req_sinr_db
    ul_mapl_db = ue_eirp_dbw + sat_gt_db_k - BOLTZMANN_DBW_K_HZ - ul_bw_dbhz - impl_margin_db - interference_margin_db - ul_req_sinr_db

    # Verdict & weaker link
    dl_pass = dl_margin_db >= 0.0
    ul_pass = ul_margin_db >= 0.0
    overall_pass = dl_pass and ul_pass
    if abs(dl_margin_db - ul_margin_db) < 0.5:
        weaker_link = "BALANCED"
    elif ul_margin_db < dl_margin_db:
        weaker_link = "UPLINK"
    else:
        weaker_link = "DOWNLINK"

    # Throughput & MCS (with 15% 5G NR control/CP overhead)
    dl_mcs = _select_mcs(dl_sinr_db)
    ul_mcs = _select_mcs(ul_sinr_db)
    dl_throughput_mbps = round(bandwidth_mhz * dl_mcs["spectral_eff_bps_hz"] * 0.85, 2) if dl_pass else 0.0
    ul_throughput_mbps = round(ul_bw_mhz * ul_mcs["spectral_eff_bps_hz"] * 0.85, 2) if ul_pass else 0.0

    # Timing & Doppler
    one_way_ms = (slant_km / SPEED_OF_LIGHT_KM_S) * 1000.0
    # Transparent payload adds feeder link (~same order as service link)
    rtt_ms = one_way_ms * (4.0 if payload_type == "transparent" else 2.0)
    slots_per_ms = scs_khz / 15.0
    k_offset_slots = math.ceil(rtt_ms * slots_per_ms)

    r_sat = EARTH_RADIUS_KM + altitude_km
    doppler_max_hz = (freq_ghz * 1e9 * geom["orbital_velocity_km_s"] * EARTH_RADIUS_KM * math.cos(math.radians(elevation_deg))) / (
        SPEED_OF_LIGHT_KM_S * r_sat
    )
    doppler_khz = doppler_max_hz / 1000.0
    # Approximate max Doppler rate near zenith
    doppler_rate_hz_s = (freq_ghz * 1e9 * (geom["orbital_velocity_km_s"] ** 2)) / (SPEED_OF_LIGHT_KM_S * altitude_km) * 0.45

    # NR Physical Channels evaluation
    # Narrowband channels (SSB, PDCCH, PRACH, PUCCH) have narrower BW / repetition gain
    nr_channels = [
        {
            "channel": "SSB",
            "direction": "DL",
            "purpose": "Initial sync & beam acquisition (240 SC)",
            "target_sinr_db": -6.0,
            "achieved_sinr_db": round(dl_sinr_db + 4.5, 2),
        },
        {
            "channel": "PDCCH",
            "direction": "DL",
            "purpose": "Downlink control (CORESET#0 / DCI)",
            "target_sinr_db": -4.0,
            "achieved_sinr_db": round(dl_sinr_db + 2.0, 2),
        },
        {
            "channel": "PDSCH",
            "direction": "DL",
            "purpose": "User data downlink",
            "target_sinr_db": dl_req_sinr_db,
            "achieved_sinr_db": round(dl_sinr_db, 2),
        },
        {
            "channel": "PRACH",
            "direction": "UL",
            "purpose": "Random access preamble (Format 0/A/B)",
            "target_sinr_db": -9.0,
            "achieved_sinr_db": round(ul_sinr_db + 5.0, 2),
        },
        {
            "channel": "PUCCH",
            "direction": "UL",
            "purpose": "HARQ-ACK & CSI feedback",
            "target_sinr_db": -5.5,
            "achieved_sinr_db": round(ul_sinr_db + 2.5, 2),
        },
        {
            "channel": "PUSCH",
            "direction": "UL",
            "purpose": "User data uplink",
            "target_sinr_db": ul_req_sinr_db,
            "achieved_sinr_db": round(ul_sinr_db, 2),
        },
    ]
    for ch in nr_channels:
        ch["margin_db"] = round(ch["achieved_sinr_db"] - ch["target_sinr_db"], 2)
        ch["status"] = "PASS" if ch["margin_db"] >= 0 else "FAIL"

    return {
        "geometry": geom,
        "losses": {
            "fspl_db": round(fspl_db, 2),
            "gaseous_loss_db": atm["gaseous_loss_db"],
            "rain_loss_db": atm["rain_loss_db"],
            "scintillation_db": round(scintillation_db, 2),
            "clutter_loss_db": round(clutter_loss_db, 2),
            "shadow_margin_db": round(shadow_margin_db, 2),
            "pol_and_pointing_db": round(pol_loss_db + pointing_loss_db, 2),
            "total_prop_loss_db": round(total_prop_loss_db, 2),
        },
        "downlink": {
            "eirp_dbw": round(sat_eirp_dbw, 2),
            "ue_gt_db_k": round(ue_gt_db_k, 2),
            "rx_power_dbw": round(dl_rx_power_dbw, 2),
            "cn0_dbhz": round(dl_cn0_dbhz, 2),
            "snr_db": round(dl_snr_db, 2),
            "sinr_db": round(dl_sinr_db, 2),
            "required_sinr_db": dl_req_sinr_db,
            "margin_db": round(dl_margin_db, 2),
            "mapl_db": round(dl_mapl_db, 2),
            "mcs_index": dl_mcs["mcs_index"],
            "modulation": dl_mcs["modulation"],
            "throughput_mbps": dl_throughput_mbps,
            "status": "PASS" if dl_pass else "FAIL",
        },
        "uplink": {
            "ue_eirp_dbw": round(ue_eirp_dbw, 2),
            "sat_gt_db_k": round(sat_gt_db_k, 2),
            "ul_bw_mhz": round(ul_bw_mhz, 2),
            "rx_power_dbw": round(ul_rx_power_dbw, 2),
            "cn0_dbhz": round(ul_cn0_dbhz, 2),
            "snr_db": round(ul_snr_db, 2),
            "sinr_db": round(ul_sinr_db, 2),
            "required_sinr_db": ul_req_sinr_db,
            "margin_db": round(ul_margin_db, 2),
            "mapl_db": round(ul_mapl_db, 2),
            "mcs_index": ul_mcs["mcs_index"],
            "modulation": ul_mcs["modulation"],
            "throughput_mbps": ul_throughput_mbps,
            "status": "PASS" if ul_pass else "FAIL",
        },
        "verdict": {
            "overall": "PASS" if overall_pass else "FAIL",
            "weaker_link": weaker_link,
            "min_margin_db": round(min(dl_margin_db, ul_margin_db), 2),
        },
        "timing_and_doppler": {
            "one_way_delay_ms": round(one_way_ms, 2),
            "rtt_ms": round(rtt_ms, 2),
            "timing_advance_ms": round(one_way_ms * 2.0, 2),
            "k_offset_slots": k_offset_slots,
            "scs_khz": scs_khz,
            "max_doppler_khz": round(doppler_khz, 2),
            "doppler_rate_hz_s": round(doppler_rate_hz_s, 1),
            "payload_type": payload_type,
        },
        "nr_channels": nr_channels,
    }


def compute_sweeps(params: dict[str, Any]) -> dict[str, list[dict[str, Any]]]:
    """Generate sweeps across elevation angle (5-90 deg) and altitude (LEO -> MEO -> GEO)."""
    elevations = [5, 10, 15, 20, 30, 40, 50, 60, 75, 90]
    el_sweep = []
    for el in elevations:
        res = compute_link_budget({**params, "elevation_deg": el})
        el_sweep.append({
            "elevation_deg": el,
            "slant_range_km": res["geometry"]["slant_range_km"],
            "fspl_db": res["losses"]["fspl_db"],
            "dl_sinr_db": res["downlink"]["sinr_db"],
            "ul_sinr_db": res["uplink"]["sinr_db"],
            "dl_throughput_mbps": res["downlink"]["throughput_mbps"],
            "ul_throughput_mbps": res["uplink"]["throughput_mbps"],
            "one_way_delay_ms": res["timing_and_doppler"]["one_way_delay_ms"],
            "doppler_khz": res["timing_and_doppler"]["max_doppler_khz"],
        })

    altitudes = [400, 600, 900, 1200, 3000, 8062, 12000, 20200, 35786]
    alt_sweep = []
    for alt in altitudes:
        res = compute_link_budget({**params, "altitude_km": alt})
        alt_sweep.append({
            "altitude_km": alt,
            "orbit_tier": "LEO" if alt <= 2000 else ("MEO" if alt < 35000 else "GEO"),
            "slant_range_km": res["geometry"]["slant_range_km"],
            "one_way_delay_ms": res["timing_and_doppler"]["one_way_delay_ms"],
            "rtt_ms": res["timing_and_doppler"]["rtt_ms"],
            "dl_sinr_db": res["downlink"]["sinr_db"],
            "ul_sinr_db": res["uplink"]["sinr_db"],
            "dl_throughput_mbps": res["downlink"]["throughput_mbps"],
            "doppler_khz": res["timing_and_doppler"]["max_doppler_khz"],
        })

    return {"elevation_sweep": el_sweep, "altitude_sweep": alt_sweep}


def compute_pass_timeline(params: dict[str, Any]) -> dict[str, Any]:
    """Simulate a satellite overhead pass (time, elevation, slant range, Doppler, handover flag)."""
    altitude_km = float(params.get("altitude_km", 600.0))
    freq_ghz = float(params.get("freq_ghz", 2.0))
    min_el_deg = float(params.get("min_elevation_deg", 10.0))

    if altitude_km >= 35000:
        # GEO appears stationary at chosen elevation
        el = float(params.get("elevation_deg", 35.0))
        res = compute_link_budget(params)
        points = [
            {
                "t_sec": t,
                "elevation_deg": el,
                "slant_range_km": res["geometry"]["slant_range_km"],
                "doppler_khz": 0.0,
                "dl_sinr_db": res["downlink"]["sinr_db"],
                "rtt_ms": res["timing_and_doppler"]["rtt_ms"],
                "visible": True,
            }
            for t in range(-300, 301, 60)
        ]
        return {
            "pass_duration_sec": 86400,
            "max_elevation_deg": el,
            "handover_events": 0,
            "points": points,
        }

    # LEO/MEO symmetric overhead pass approximation
    max_el = min(88.0, max(35.0, float(params.get("elevation_deg", 65.0))))
    r_sat = EARTH_RADIUS_KM + altitude_km
    v_orb = math.sqrt(GM_KM3_S2 / r_sat)
    ang_rate = v_orb / r_sat  # rad/s
    half_pass_rad = math.acos(min(0.999, (EARTH_RADIUS_KM / r_sat) * math.cos(math.radians(min_el_deg)))) - math.radians(min_el_deg)
    half_dur_s = max(120, int(half_pass_rad / ang_rate))
    step_s = max(15, half_dur_s // 12)

    points = []
    for t in range(-half_dur_s, half_dur_s + 1, step_s):
        frac = abs(t) / max(1, half_dur_s)
        el = max(min_el_deg, max_el * math.cos(frac * math.pi / 2.0) ** 0.85)
        res = compute_link_budget({**params, "elevation_deg": el})
        # Signed Doppler: positive approaching, negative receding
        sign = -1.0 if t > 0 else (1.0 if t < 0 else 0.0)
        signed_doppler = round(sign * res["timing_and_doppler"]["max_doppler_khz"] * math.sin(frac * math.pi / 2.0), 2)
        points.append({
            "t_sec": t,
            "elevation_deg": round(el, 1),
            "slant_range_km": res["geometry"]["slant_range_km"],
            "doppler_khz": signed_doppler,
            "dl_sinr_db": res["downlink"]["sinr_db"],
            "rtt_ms": res["timing_and_doppler"]["rtt_ms"],
            "visible": el >= min_el_deg,
        })

    return {
        "pass_duration_sec": half_dur_s * 2,
        "max_elevation_deg": round(max_el, 1),
        "handover_events": 2 if altitude_km < 2000 else 1,
        "points": points,
    }


def run_3gpp_validation() -> list[dict[str, Any]]:
    """Compare solver outputs against published 3GPP TR 38.821 reference cases."""
    results = []
    for case in REFERENCE_CASES_3GPP:
        computed = compute_link_budget(case["params"])
        exp = case["expected"]
        act_slant = computed["geometry"]["slant_range_km"]
        act_fspl = computed["losses"]["fspl_db"]
        act_delay = computed["timing_and_doppler"]["one_way_delay_ms"]
        act_snr = computed["downlink"]["snr_db"]

        results.append({
            "id": case["id"],
            "standard": case["standard"],
            "name": case["name"],
            "metrics": [
                {
                    "metric": "Slant Range (km)",
                    "expected": exp["slant_range_km"],
                    "computed": act_slant,
                    "delta": round(act_slant - exp["slant_range_km"], 2),
                },
                {
                    "metric": "FSPL (dB)",
                    "expected": exp["fspl_db"],
                    "computed": act_fspl,
                    "delta": round(act_fspl - exp["fspl_db"], 2),
                },
                {
                    "metric": "One-Way Delay (ms)",
                    "expected": exp["one_way_delay_ms"],
                    "computed": act_delay,
                    "delta": round(act_delay - exp["one_way_delay_ms"], 2),
                },
                {
                    "metric": "DL SNR (dB)",
                    "expected": exp["dl_snr_db"],
                    "computed": act_snr,
                    "delta": round(act_snr - exp["dl_snr_db"], 2),
                },
            ],
            "within_tolerance": abs(act_fspl - exp["fspl_db"]) < 1.0 and abs(act_delay - exp["one_way_delay_ms"]) < 1.0,
        })
    return results

