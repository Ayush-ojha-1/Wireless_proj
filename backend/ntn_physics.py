"""3GPP TR 38.811 / TR 38.821 and ITU-R P.618 / P.676 RF physics engine for 5G NTN."""

from __future__ import annotations

import math
from typing import Any

from presets import ENVIRONMENT_PRESETS, REFERENCE_CASES_3GPP, UE_PRESETS

EARTH_RADIUS_KM = 6371.0
GM_KM3_S2 = 398600.4418
SPEED_OF_LIGHT_M_S = 299792458.0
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


def compute_dish_metrics(
    dish_diameter_m: float,
    aperture_eff: float,
    dl_freq_ghz: float,
    ul_freq_ghz: float,
    tx_power_w: float,
    obo_db: float,
    sat_nf_db: float,
) -> dict[str, float]:
    """Compute satellite parabolic dish gain, 3 dB beamwidth, EIRP, and G/T from physical dimensions."""
    d_m = max(0.1, dish_diameter_m)
    eff = max(0.3, min(0.85, aperture_eff))

    lam_dl = SPEED_OF_LIGHT_M_S / (dl_freq_ghz * 1e9)
    lam_ul = SPEED_OF_LIGHT_M_S / (ul_freq_ghz * 1e9)

    gain_dl_dbi = 10.0 * math.log10(eff * ((math.pi * d_m / lam_dl) ** 2))
    gain_ul_dbi = 10.0 * math.log10(eff * ((math.pi * d_m / lam_ul) ** 2))

    beamwidth_dl_deg = 70.0 * lam_dl / d_m
    beamwidth_ul_deg = 70.0 * lam_ul / d_m

    tx_power_dbw = 10.0 * math.log10(max(0.1, tx_power_w))
    eirp_dbw = tx_power_dbw - max(0.0, obo_db) + gain_dl_dbi

    # Satellite LNA system temperature (Earth-facing ~290 K + LNA NF)
    t_sys_sat = 290.0 + 290.0 * (10.0 ** (sat_nf_db / 10.0) - 1.0)
    sat_gt_db_k = gain_ul_dbi - 10.0 * math.log10(t_sys_sat)

    return {
        "dish_diameter_m": round(d_m, 2),
        "aperture_eff": round(eff, 2),
        "sat_gain_dl_dbi": round(gain_dl_dbi, 2),
        "sat_gain_ul_dbi": round(gain_ul_dbi, 2),
        "beamwidth_dl_deg": round(beamwidth_dl_deg, 2),
        "beamwidth_ul_deg": round(beamwidth_ul_deg, 2),
        "tx_power_dbw": round(tx_power_dbw, 2),
        "eirp_dbw": round(eirp_dbw, 2),
        "sat_gt_db_k": round(sat_gt_db_k, 2),
    }


def compute_geometry(altitude_km: float, elevation_deg: float, beamwidth_deg: float = 4.4) -> dict[str, float]:
    """Compute NTN slant range, nadir/central angle, footprint radius, velocity, and orbital period."""
    el_rad = math.radians(max(1.0, min(90.0, elevation_deg)))
    r_sat = EARTH_RADIUS_KM + altitude_km

    slant_range_km = (
        math.sqrt((EARTH_RADIUS_KM * math.sin(el_rad)) ** 2 + altitude_km ** 2 + 2 * EARTH_RADIUS_KM * altitude_km)
        - EARTH_RADIUS_KM * math.sin(el_rad)
    )

    sin_nadir = min(1.0, (EARTH_RADIUS_KM / r_sat) * math.cos(el_rad))
    nadir_deg = math.degrees(math.asin(sin_nadir))
    central_angle_rad = math.pi / 2.0 - el_rad - math.radians(nadir_deg)
    footprint_radius_km = EARTH_RADIUS_KM * central_angle_rad

    beam_footprint_km = 2.0 * slant_range_km * math.tan(math.radians(min(60.0, beamwidth_deg) / 2.0)) / max(0.2, math.sin(el_rad))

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

    if freq_ghz < 4.0:
        zenith_gas_db = 0.035 + 0.005 * freq_ghz
    elif freq_ghz < 15.0:
        zenith_gas_db = 0.06 + 0.015 * (freq_ghz - 4.0)
    else:
        zenith_gas_db = 0.22 + 0.045 * max(0.0, freq_ghz - 15.0)
    gas_loss_db = zenith_gas_db / sin_el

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


def diagnose_config(
    params: dict[str, Any],
    hardware: dict[str, float],
    geometry: dict[str, float],
    dl_losses: dict[str, float],
    ul_losses: dict[str, float],
    downlink: dict[str, Any],
    uplink: dict[str, Any],
    timing: dict[str, Any],
) -> list[dict[str, str]]:
    """Inspect user RF configuration for potential problems and return actionable engineering fixes."""
    issues: list[dict[str, str]] = []

    orbit_type = str(params.get("orbit_type", "LEO"))
    altitude_km = float(params.get("altitude_km", 600.0))
    el_deg = float(params.get("elevation_deg", 30.0))
    min_el_deg = float(params.get("min_elevation_deg", 10.0))
    dl_freq = float(params.get("dl_freq_ghz", params.get("freq_ghz", 2.0)))
    ul_freq = float(params.get("ul_freq_ghz", dl_freq))
    bw_mhz = float(params.get("bandwidth_mhz", 30.0))
    scs_khz = int(params.get("scs_khz", 15))
    dish_m = hardware.get("dish_diameter_m")

    # 1. Downlink margin failure or tight margin
    if downlink["margin_db"] < 0:
        deficit = abs(downlink["margin_db"])
        suggested_dish = round(dish_m * (10 ** (deficit / 20.0)), 2) if dish_m else None
        fix_dish = f"Increase satellite dish from {dish_m} m to ≥ {suggested_dish} m, " if suggested_dish else ""
        issues.append({
            "severity": "error",
            "code": "DL_MARGIN_FAIL",
            "title": f"Downlink Fails by {deficit:.1f} dB",
            "problem": f"DL SINR ({downlink['sinr_db']} dB) is below the {downlink['required_sinr_db']} dB QPSK threshold at {altitude_km:,.0f} km.",
            "fix": f"{fix_dish}increase satellite Tx power, or narrow transponder bandwidth from {bw_mhz} MHz to {max(5.0, round(bw_mhz / (10 ** (deficit / 10.0)), 1))} MHz.",
        })
    elif downlink["margin_db"] < 3.0:
        issues.append({
            "severity": "warning",
            "code": "DL_MARGIN_TIGHT",
            "title": f"Low Downlink Fade Margin ({downlink['margin_db']} dB)",
            "problem": "Downlink passes in clear sky, but < 3 dB margin leaves little headroom for rain or pointing errors.",
            "fix": "Target ≥ 3–5 dB margin by raising satellite Tx power or increasing dish diameter by ~25%.",
        })

    # 2. Uplink margin failure or tight margin
    if uplink["margin_db"] < 0:
        deficit = abs(uplink["margin_db"])
        suggested_dish = round(dish_m * (10 ** (deficit / 20.0)), 2) if dish_m else None
        fix_dish = f"increase satellite dish to ≥ {suggested_dish} m (boosts G/T), " if suggested_dish else ""
        issues.append({
            "severity": "error",
            "code": "UL_MARGIN_FAIL",
            "title": f"Uplink Fails by {deficit:.1f} dB (UE Power-Limited)",
            "problem": f"UL SINR ({uplink['sinr_db']} dB) is below {uplink['required_sinr_db']} dB over {uplink['ul_bw_mhz']} MHz.",
            "fix": f"Use a higher-gain UE terminal (e.g. VSAT), {fix_dish}or narrow UL active RB allocation.",
        })

    # 3. Rain attenuation vulnerability
    max_rain_loss = max(dl_losses["rain_loss_db"], ul_losses["rain_loss_db"])
    if max_rain_loss >= 3.0:
        issues.append({
            "severity": "warning",
            "code": "RAIN_FADE_HIGH",
            "title": f"Severe Rain Attenuation ({max_rain_loss} dB)",
            "problem": f"High-frequency link ({max(dl_freq, ul_freq)} GHz) suffers {max_rain_loss} dB rain loss at {el_deg}° elevation.",
            "fix": "Raise minimum elevation mask to ≥ 25°, add adaptive coding & modulation (ACM), or use S/Ku-band.",
        })

    # 4. Ultra-narrow beamwidth / pointing sensitivity
    bw_deg = hardware.get("beamwidth_dl_deg", 4.4)
    if bw_deg < 0.6 and orbit_type in ("LEO", "MEO"):
        issues.append({
            "severity": "warning",
            "code": "NARROW_BEAM_TRACKING",
            "title": f"Very Narrow Beamwidth ({bw_deg}°) on Moving {orbit_type}",
            "problem": f"A {dish_m} m dish at {dl_freq} GHz yields a {bw_deg}° beam ({geometry['beam_diameter_km']} km spot) on a fast-moving {orbit_type} satellite.",
            "fix": "Ensure closed-loop gimbal/phased-array tracking (< 0.1° error) or reduce dish size for wider beam coverage.",
        })

    # 5. Doppler vs. Subcarrier Spacing (SCS)
    max_doppler = max(timing["max_doppler_dl_khz"], timing["max_doppler_ul_khz"])
    if max_doppler > scs_khz * 0.75:
        rec_scs = 60 if max_doppler < 120 else 120
        issues.append({
            "severity": "warning",
            "code": "DOPPLER_VS_SCS",
            "title": f"High Doppler (±{max_doppler} kHz) vs. {scs_khz} kHz SCS",
            "problem": "Doppler shift exceeds 75% of subcarrier spacing, risking ICI and PRACH acquisition failure.",
            "fix": f"Increase SCS to {rec_scs} kHz and enable GNSS-aided UE Doppler pre-compensation (3GPP Rel-17).",
        })

    # 6. High-latency RTT / HARQ stall risk
    if timing["rtt_ms"] > 50.0:
        issues.append({
            "severity": "info",
            "code": "HIGH_RTT_HARQ",
            "title": f"Long Propagation RTT ({timing['rtt_ms']} ms)",
            "problem": f"{orbit_type} RTT requires K_offset = {timing['k_offset_slots']} slots and can stall standard 16-process NR HARQ.",
            "fix": "Enable 3GPP Rel-17 HARQ feedback disabling (mode B) and rely on RLC AM retransmissions.",
        })

    # 7. Elevation below minimum mask
    if el_deg < min_el_deg:
        issues.append({
            "severity": "error",
            "code": "BELOW_EL_MASK",
            "title": f"Elevation ({el_deg}°) Below Min Mask ({min_el_deg}°)",
            "problem": "Satellite is below your configured minimum elevation angle, causing severe clutter/atmospheric loss.",
            "fix": f"Wait for a higher pass (≥ {min_el_deg}°) or select another visible satellite.",
        })

    if not issues:
        issues.append({
            "severity": "ok",
            "code": "CONFIG_HEALTHY",
            "title": "Configuration Healthy Across All Checks",
            "problem": f"Both DL (+{downlink['margin_db']} dB) and UL (+{uplink['margin_db']} dB) pass with clean Doppler and fade margins.",
            "fix": "No changes needed. Ready for 3GPP channel & pass verification.",
        })

    return issues


def compute_link_budget(params: dict[str, Any]) -> dict[str, Any]:
    """Compute complete DL and UL 5G NTN link budgets, dish-derived RF hardware, and Config Advisor diagnostics."""
    altitude_km = float(params.get("altitude_km", 600.0))
    elevation_deg = float(params.get("elevation_deg", 30.0))
    dl_freq_ghz = float(params.get("dl_freq_ghz", params.get("freq_ghz", 2.0)))
    ul_freq_ghz = float(params.get("ul_freq_ghz", dl_freq_ghz))
    bandwidth_mhz = float(params.get("bandwidth_mhz", 30.0))
    scs_khz = int(params.get("scs_khz", 15))
    payload_type = str(params.get("payload_type", "transparent"))

    # If dish diameter is provided, derive EIRP, G/T, and beamwidth physically
    use_dish_model = params.get("sat_dish_diameter_m") is not None
    if use_dish_model:
        dish_m = float(params.get("sat_dish_diameter_m", 1.2))
        aperture_eff = float(params.get("sat_aperture_eff", 0.65))
        tx_power_w = float(params.get("sat_tx_power_w", 40.0))
        obo_db = float(params.get("sat_obo_db", 2.0))
        sat_nf_db = float(params.get("sat_noise_figure_db", 2.5))
        hardware = compute_dish_metrics(dish_m, aperture_eff, dl_freq_ghz, ul_freq_ghz, tx_power_w, obo_db, sat_nf_db)
        sat_eirp_dbw = hardware["eirp_dbw"]
        sat_gt_db_k = hardware["sat_gt_db_k"]
        beamwidth_deg = hardware["beamwidth_dl_deg"]
    else:
        sat_eirp_dbw = float(params.get("sat_eirp_dbw", 48.8))
        sat_gt_db_k = float(params.get("sat_gt_db_k", 1.1))
        beamwidth_deg = float(params.get("beamwidth_deg", 4.4))
        hardware = {
            "dish_diameter_m": None,
            "aperture_eff": None,
            "sat_gain_dl_dbi": None,
            "sat_gain_ul_dbi": None,
            "beamwidth_dl_deg": beamwidth_deg,
            "beamwidth_ul_deg": beamwidth_deg,
            "tx_power_dbw": None,
            "eirp_dbw": sat_eirp_dbw,
            "sat_gt_db_k": sat_gt_db_k,
        }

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
    impl_margin_db = 1.5
    interference_margin_db = float(params.get("interference_margin_db", 1.0))

    geom = compute_geometry(altitude_km, elevation_deg, beamwidth_deg)
    slant_km = geom["slant_range_km"]

    # --- DOWNLINK PROPAGATION (at dl_freq_ghz) ---
    dl_fspl_db = 32.45 + 20.0 * math.log10(dl_freq_ghz * 1000.0) + 20.0 * math.log10(slant_km)
    dl_atm = compute_atmospheric_and_rain_loss(dl_freq_ghz, elevation_deg, rain_rate)
    dl_pol_pt_db = (0.2 if dl_freq_ghz < 6.0 else 0.5) + (0.3 if ue_gain_dbi < 10 else 0.8)
    dl_total_prop_db = (
        dl_fspl_db + dl_atm["gaseous_loss_db"] + dl_atm["rain_loss_db"]
        + scintillation_db + clutter_loss_db + shadow_margin_db + dl_pol_pt_db
    )

    # --- UPLINK PROPAGATION (at ul_freq_ghz) ---
    ul_fspl_db = 32.45 + 20.0 * math.log10(ul_freq_ghz * 1000.0) + 20.0 * math.log10(slant_km)
    ul_atm = compute_atmospheric_and_rain_loss(ul_freq_ghz, elevation_deg, rain_rate)
    ul_pol_pt_db = (0.2 if ul_freq_ghz < 6.0 else 0.5) + (0.3 if ue_gain_dbi < 10 else 0.8)
    ul_total_prop_db = (
        ul_fspl_db + ul_atm["gaseous_loss_db"] + ul_atm["rain_loss_db"]
        + scintillation_db + clutter_loss_db + shadow_margin_db + ul_pol_pt_db
    )

    bw_dbhz = 10.0 * math.log10(bandwidth_mhz * 1e6)

    # --- DOWNLINK ---
    t_sys_ue = ue_temp_k + 290.0 * (10.0 ** (ue_nf_db / 10.0) - 1.0)
    ue_gt_db_k = ue_gain_dbi - 10.0 * math.log10(t_sys_ue)

    dl_rx_power_dbw = sat_eirp_dbw - dl_total_prop_db + ue_gain_dbi
    dl_cn0_dbhz = sat_eirp_dbw - dl_total_prop_db + ue_gt_db_k - BOLTZMANN_DBW_K_HZ
    dl_snr_db = dl_cn0_dbhz - bw_dbhz - impl_margin_db
    dl_sinr_db = dl_snr_db - interference_margin_db
    dl_req_sinr_db = -3.0
    dl_margin_db = dl_sinr_db - dl_req_sinr_db
    dl_mapl_db = sat_eirp_dbw + ue_gt_db_k - BOLTZMANN_DBW_K_HZ - bw_dbhz - impl_margin_db - interference_margin_db - dl_req_sinr_db

    # --- UPLINK ---
    ue_tx_dbw = ue_tx_dbm - 30.0
    ue_eirp_dbw = ue_tx_dbw + ue_gain_dbi
    ul_bw_mhz = float(params.get("ul_bandwidth_mhz") or max(0.36, min(bandwidth_mhz, bandwidth_mhz * 0.25)))
    ul_bw_dbhz = 10.0 * math.log10(ul_bw_mhz * 1e6)

    ul_rx_power_dbw = ue_eirp_dbw - ul_total_prop_db + sat_gt_db_k
    ul_cn0_dbhz = ue_eirp_dbw - ul_total_prop_db + sat_gt_db_k - BOLTZMANN_DBW_K_HZ
    ul_snr_db = ul_cn0_dbhz - ul_bw_dbhz - impl_margin_db
    ul_sinr_db = ul_snr_db - interference_margin_db
    ul_req_sinr_db = -4.0
    ul_margin_db = ul_sinr_db - ul_req_sinr_db
    ul_mapl_db = ue_eirp_dbw + sat_gt_db_k - BOLTZMANN_DBW_K_HZ - ul_bw_dbhz - impl_margin_db - interference_margin_db - ul_req_sinr_db

    dl_pass = dl_margin_db >= 0.0
    ul_pass = ul_margin_db >= 0.0
    overall_pass = dl_pass and ul_pass
    if abs(dl_margin_db - ul_margin_db) < 0.5:
        weaker_link = "BALANCED"
    elif ul_margin_db < dl_margin_db:
        weaker_link = "UPLINK"
    else:
        weaker_link = "DOWNLINK"

    dl_mcs = _select_mcs(dl_sinr_db)
    ul_mcs = _select_mcs(ul_sinr_db)
    dl_throughput_mbps = round(bandwidth_mhz * dl_mcs["spectral_eff_bps_hz"] * 0.85, 2) if dl_pass else 0.0
    ul_throughput_mbps = round(ul_bw_mhz * ul_mcs["spectral_eff_bps_hz"] * 0.85, 2) if ul_pass else 0.0

    # --- TIMING & DOPPLER ---
    one_way_ms = (slant_km / SPEED_OF_LIGHT_KM_S) * 1000.0
    rtt_ms = one_way_ms * (4.0 if payload_type == "transparent" else 2.0)
    k_offset_slots = math.ceil(rtt_ms * (scs_khz / 15.0))

    r_sat = EARTH_RADIUS_KM + altitude_km
    doppler_factor = (geom["orbital_velocity_km_s"] * EARTH_RADIUS_KM * math.cos(math.radians(elevation_deg))) / (
        SPEED_OF_LIGHT_KM_S * r_sat
    )
    doppler_dl_khz = (dl_freq_ghz * 1e9 * doppler_factor) / 1000.0
    doppler_ul_khz = (ul_freq_ghz * 1e9 * doppler_factor) / 1000.0
    doppler_rate_hz_s = (dl_freq_ghz * 1e9 * (geom["orbital_velocity_km_s"] ** 2)) / (SPEED_OF_LIGHT_KM_S * altitude_km) * 0.45

    nr_channels = [
        {"channel": "SSB", "direction": "DL", "purpose": "Initial sync & beam acquisition (240 SC)", "target_sinr_db": -6.0, "achieved_sinr_db": round(dl_sinr_db + 4.5, 2)},
        {"channel": "PDCCH", "direction": "DL", "purpose": "Downlink control (CORESET#0 / DCI)", "target_sinr_db": -4.0, "achieved_sinr_db": round(dl_sinr_db + 2.0, 2)},
        {"channel": "PDSCH", "direction": "DL", "purpose": "User data downlink", "target_sinr_db": dl_req_sinr_db, "achieved_sinr_db": round(dl_sinr_db, 2)},
        {"channel": "PRACH", "direction": "UL", "purpose": "Random access preamble (Format 0/A/B)", "target_sinr_db": -9.0, "achieved_sinr_db": round(ul_sinr_db + 5.0, 2)},
        {"channel": "PUCCH", "direction": "UL", "purpose": "HARQ-ACK & CSI feedback", "target_sinr_db": -5.5, "achieved_sinr_db": round(ul_sinr_db + 2.5, 2)},
        {"channel": "PUSCH", "direction": "UL", "purpose": "User data uplink", "target_sinr_db": ul_req_sinr_db, "achieved_sinr_db": round(ul_sinr_db, 2)},
    ]
    for ch in nr_channels:
        ch["margin_db"] = round(ch["achieved_sinr_db"] - ch["target_sinr_db"], 2)
        ch["status"] = "PASS" if ch["margin_db"] >= 0 else "FAIL"

    losses_out = {
        "fspl_db": round(dl_fspl_db, 2),
        "ul_fspl_db": round(ul_fspl_db, 2),
        "gaseous_loss_db": dl_atm["gaseous_loss_db"],
        "ul_gaseous_loss_db": ul_atm["gaseous_loss_db"],
        "rain_loss_db": dl_atm["rain_loss_db"],
        "ul_rain_loss_db": ul_atm["rain_loss_db"],
        "scintillation_db": round(scintillation_db, 2),
        "clutter_loss_db": round(clutter_loss_db, 2),
        "shadow_margin_db": round(shadow_margin_db, 2),
        "pol_and_pointing_db": round(dl_pol_pt_db, 2),
        "total_prop_loss_db": round(dl_total_prop_db, 2),
        "ul_total_prop_loss_db": round(ul_total_prop_db, 2),
    }

    downlink_out = {
        "freq_ghz": round(dl_freq_ghz, 3),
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
    }

    uplink_out = {
        "freq_ghz": round(ul_freq_ghz, 3),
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
    }

    timing_out = {
        "one_way_delay_ms": round(one_way_ms, 2),
        "rtt_ms": round(rtt_ms, 2),
        "timing_advance_ms": round(one_way_ms * 2.0, 2),
        "k_offset_slots": k_offset_slots,
        "scs_khz": scs_khz,
        "max_doppler_khz": round(doppler_dl_khz, 2),
        "max_doppler_dl_khz": round(doppler_dl_khz, 2),
        "max_doppler_ul_khz": round(doppler_ul_khz, 2),
        "doppler_rate_hz_s": round(doppler_rate_hz_s, 1),
        "payload_type": payload_type,
    }

    diagnostics = diagnose_config(
        params=params,
        hardware=hardware,
        geometry=geom,
        dl_losses={"rain_loss_db": dl_atm["rain_loss_db"]},
        ul_losses={"rain_loss_db": ul_atm["rain_loss_db"]},
        downlink=downlink_out,
        uplink=uplink_out,
        timing=timing_out,
    )

    return {
        "hardware": hardware,
        "geometry": geom,
        "losses": losses_out,
        "downlink": downlink_out,
        "uplink": uplink_out,
        "verdict": {
            "overall": "PASS" if overall_pass else "FAIL",
            "weaker_link": weaker_link,
            "min_margin_db": round(min(dl_margin_db, ul_margin_db), 2),
        },
        "timing_and_doppler": timing_out,
        "nr_channels": nr_channels,
        "diagnostics": diagnostics,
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
    min_el_deg = float(params.get("min_elevation_deg", 10.0))

    if altitude_km >= 35000:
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

    max_el = min(88.0, max(35.0, float(params.get("elevation_deg", 65.0))))
    r_sat = EARTH_RADIUS_KM + altitude_km
    v_orb = math.sqrt(GM_KM3_S2 / r_sat)
    ang_rate = v_orb / r_sat
    half_pass_rad = math.acos(min(0.999, (EARTH_RADIUS_KM / r_sat) * math.cos(math.radians(min_el_deg)))) - math.radians(min_el_deg)
    half_dur_s = max(120, int(half_pass_rad / ang_rate))
    step_s = max(15, half_dur_s // 12)

    points = []
    for t in range(-half_dur_s, half_dur_s + 1, step_s):
        frac = abs(t) / max(1, half_dur_s)
        el = max(min_el_deg, max_el * math.cos(frac * math.pi / 2.0) ** 0.85)
        res = compute_link_budget({**params, "elevation_deg": el})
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
                {"metric": "Slant Range (km)", "expected": exp["slant_range_km"], "computed": act_slant, "delta": round(act_slant - exp["slant_range_km"], 2)},
                {"metric": "FSPL (dB)", "expected": exp["fspl_db"], "computed": act_fspl, "delta": round(act_fspl - exp["fspl_db"], 2)},
                {"metric": "One-Way Delay (ms)", "expected": exp["one_way_delay_ms"], "computed": act_delay, "delta": round(act_delay - exp["one_way_delay_ms"], 2)},
                {"metric": "DL SNR (dB)", "expected": exp["dl_snr_db"], "computed": act_snr, "delta": round(act_snr - exp["dl_snr_db"], 2)},
            ],
            "within_tolerance": abs(act_fspl - exp["fspl_db"]) < 1.0 and abs(act_delay - exp["one_way_delay_ms"]) < 1.0,
        })
    return results
