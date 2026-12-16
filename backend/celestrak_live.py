"""Live CelesTrak GP/OMM fetcher and SGP4 orbital propagator (zero fake satellite data)."""

from __future__ import annotations

import json
import math
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

import httpx
from sgp4 import omm
from sgp4.api import Satrec, jday


def _gstime(jd_ut1: float) -> float:
    """Compute Greenwich Mean Sidereal Time (rad) from Julian Date."""
    tut1 = (jd_ut1 - 2451545.0) / 36525.0
    sec = (
        67310.54841
        + (876600.0 * 3600.0 + 8640184.812866) * tut1
        + 0.093104 * (tut1 ** 2)
        - 6.2e-6 * (tut1 ** 3)
    )
    deg = ((sec / 240.0) % 360.0)
    return math.radians(deg)

EARTH_RADIUS_KM = 6378.137
OMEGA_EARTH = 7.2921150e-5  # rad/s
CACHE_DIR = Path(__file__).resolve().parent / ".cache"
CACHE_TTL_SEC = 900  # 15 minutes


def _fetch_group(group: str) -> list[dict[str, Any]]:
    """Fetch live GP JSON from CelesTrak with a 15-minute disk cache."""
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    cache_file = CACHE_DIR / f"{group}.json"

    if cache_file.exists() and (time.time() - cache_file.stat().st_mtime) < CACHE_TTL_SEC:
        return json.loads(cache_file.read_text(encoding="utf-8"))

    url = f"https://celestrak.org/NORAD/elements/gp.php?GROUP={group}&FORMAT=json"
    with httpx.Client(timeout=15.0, follow_redirects=True) as client:
        resp = client.get(url)
        resp.raise_for_status()
        data = resp.json()

    cache_file.write_text(json.dumps(data), encoding="utf-8")
    return data


def _eci_to_ecef(r_eci: tuple[float, float, float], v_eci: tuple[float, float, float], gmst_rad: float):
    """Rotate ECI position and velocity vectors into ECEF."""
    cos_g = math.cos(gmst_rad)
    sin_g = math.sin(gmst_rad)

    x, y, z = r_eci
    vx, vy, vz = v_eci

    rx = cos_g * x + sin_g * y
    ry = -sin_g * x + cos_g * y
    rz = z

    # v_ecef = R * v_eci - omega x r_ecef
    vrx = cos_g * vx + sin_g * vy + OMEGA_EARTH * ry
    vry = -sin_g * vx + cos_g * vy - OMEGA_EARTH * rx
    vrz = vz

    return (rx, ry, rz), (vrx, vry, vrz)


def _geodetic_to_ecef(lat_deg: float, lon_deg: float, alt_km: float = 0.0) -> tuple[float, float, float]:
    """Convert geodetic lat/lon/alt to spherical-Earth ECEF (km)."""
    lat = math.radians(lat_deg)
    lon = math.radians(lon_deg)
    r = EARTH_RADIUS_KM + alt_km
    return (
        r * math.cos(lat) * math.cos(lon),
        r * math.cos(lat) * math.sin(lon),
        r * math.sin(lat),
    )


def _look_angles(
    r_sat_ecef: tuple[float, float, float],
    v_sat_ecef: tuple[float, float, float],
    ue_lat_deg: float,
    ue_lon_deg: float,
) -> dict[str, float]:
    """Compute real slant range, elevation, azimuth, and range-rate from UE to satellite."""
    r_ue = _geodetic_to_ecef(ue_lat_deg, ue_lon_deg, 0.0)
    dx = r_sat_ecef[0] - r_ue[0]
    dy = r_sat_ecef[1] - r_ue[1]
    dz = r_sat_ecef[2] - r_ue[2]
    slant_km = math.sqrt(dx * dx + dy * dy + dz * dz)

    lat = math.radians(ue_lat_deg)
    lon = math.radians(ue_lon_deg)
    sin_lat, cos_lat = math.sin(lat), math.cos(lat)
    sin_lon, cos_lon = math.sin(lon), math.cos(lon)

    # Topocentric SEZ frame
    south = sin_lat * cos_lon * dx + sin_lat * sin_lon * dy - cos_lat * dz
    east = -sin_lon * dx + cos_lon * dy
    zenith = cos_lat * cos_lon * dx + cos_lat * sin_lon * dy + sin_lat * dz

    el_rad = math.asin(max(-1.0, min(1.0, zenith / max(1e-6, slant_km))))
    az_rad = math.atan2(east, -south)
    if az_rad < 0:
        az_rad += 2.0 * math.pi

    range_rate_km_s = (dx * v_sat_ecef[0] + dy * v_sat_ecef[1] + dz * v_sat_ecef[2]) / max(1e-6, slant_km)

    return {
        "slant_range_km": round(slant_km, 2),
        "elevation_deg": round(math.degrees(el_rad), 2),
        "azimuth_deg": round(math.degrees(az_rad), 2),
        "range_rate_km_s": round(range_rate_km_s, 4),
    }


def propagate_gp_at(gp: dict[str, Any], dt: datetime, ue_lat: float, ue_lon: float) -> dict[str, Any] | None:
    """Propagate a single CelesTrak GP record to UTC datetime dt using SGP4."""
    satrec = Satrec()
    omm.initialize(satrec, gp)

    jd, fr = jday(dt.year, dt.month, dt.day, dt.hour, dt.minute, dt.second + dt.microsecond * 1e-6)
    err, r_eci, v_eci = satrec.sgp4(jd, fr)
    if err != 0:
        return None

    gmst_rad = _gstime(jd + fr)
    r_ecef, v_ecef = _eci_to_ecef(tuple(r_eci), tuple(v_eci), gmst_rad)
    r_mag = math.sqrt(sum(c * c for c in r_ecef))
    v_mag = math.sqrt(sum(c * c for c in v_eci))

    lat_deg = math.degrees(math.asin(max(-1.0, min(1.0, r_ecef[2] / max(1e-6, r_mag)))))
    lon_deg = math.degrees(math.atan2(r_ecef[1], r_ecef[0]))
    alt_km = r_mag - EARTH_RADIUS_KM

    look = _look_angles(r_ecef, v_ecef, ue_lat, ue_lon)

    return {
        "norad_id": int(gp["NORAD_CAT_ID"]),
        "name": gp["OBJECT_NAME"].strip(),
        "epoch": gp["EPOCH"],
        "inclination_deg": round(float(gp["INCLINATION"]), 2),
        "raan_deg": round(float(gp["RA_OF_ASC_NODE"]), 2),
        "arg_latitude_deg": round((float(gp["ARG_OF_PERICENTER"]) + float(gp["MEAN_ANOMALY"])) % 360.0, 2),
        "mean_motion": float(gp["MEAN_MOTION"]),
        "altitude_km": round(alt_km, 1),
        "velocity_km_s": round(v_mag, 3),
        "sub_lat_deg": round(lat_deg, 3),
        "sub_lon_deg": round(lon_deg, 3),
        **look,
    }


def _classify_orbit(alt_km: float) -> str:
    if alt_km <= 2000.0:
        return "LEO"
    if alt_km < 34000.0:
        return "MEO"
    return "GEO"


def _infer_rf_profile(name: str, orbit_type: str) -> dict[str, Any]:
    """Assign realistic band, DL/UL frequencies, dish size, and HPA power matching the real satellite class."""
    upper = name.upper()
    if "IRIDIUM" in upper:
        return {"freq_ghz": 1.62, "dl_freq_ghz": 1.621, "ul_freq_ghz": 1.618, "band_name": "L-Band (MSS)", "bandwidth_mhz": 10.0, "scs_khz": 15, "sat_dish_diameter_m": 1.4, "sat_aperture_eff": 0.65, "sat_tx_power_w": 50.0, "sat_obo_db": 1.5, "sat_noise_figure_db": 2.5, "payload_type": "regenerative"}
    if "ONEWEB" in upper:
        return {"freq_ghz": 11.7, "dl_freq_ghz": 11.7, "ul_freq_ghz": 14.25, "band_name": "Ku-Band", "bandwidth_mhz": 100.0, "scs_khz": 60, "sat_dish_diameter_m": 0.85, "sat_aperture_eff": 0.65, "sat_tx_power_w": 35.0, "sat_obo_db": 2.0, "sat_noise_figure_db": 2.2, "payload_type": "transparent"}
    if "STARLINK" in upper:
        return {"freq_ghz": 11.5, "dl_freq_ghz": 11.5, "ul_freq_ghz": 14.2, "band_name": "Ku-Band (n510)", "bandwidth_mhz": 100.0, "scs_khz": 60, "sat_dish_diameter_m": 0.9, "sat_aperture_eff": 0.65, "sat_tx_power_w": 45.0, "sat_obo_db": 2.0, "sat_noise_figure_db": 2.0, "payload_type": "regenerative"}
    if "O3B" in upper or "SES" in upper:
        return {"freq_ghz": 19.7, "dl_freq_ghz": 19.7, "ul_freq_ghz": 29.5, "band_name": "Ka-Band (MEO)", "bandwidth_mhz": 100.0, "scs_khz": 60, "sat_dish_diameter_m": 1.2, "sat_aperture_eff": 0.68, "sat_tx_power_w": 80.0, "sat_obo_db": 2.0, "sat_noise_figure_db": 2.2, "payload_type": "transparent"}
    if "GALILEO" in upper or "GPS" in upper:
        return {"freq_ghz": 1.575, "dl_freq_ghz": 1.575, "ul_freq_ghz": 1.575, "band_name": "L-Band", "bandwidth_mhz": 20.0, "scs_khz": 15, "sat_dish_diameter_m": 1.6, "sat_aperture_eff": 0.65, "sat_tx_power_w": 60.0, "sat_obo_db": 1.5, "sat_noise_figure_db": 2.5, "payload_type": "transparent"}
    if "INMARSAT" in upper or "GSAT" in upper:
        return {"freq_ghz": 2.0, "dl_freq_ghz": 2.0, "ul_freq_ghz": 1.98, "band_name": "S/L-Band (MSS)", "bandwidth_mhz": 30.0, "scs_khz": 15, "sat_dish_diameter_m": 9.0, "sat_aperture_eff": 0.65, "sat_tx_power_w": 120.0, "sat_obo_db": 2.0, "sat_noise_figure_db": 2.2, "payload_type": "transparent"}
    if orbit_type == "GEO":
        return {"freq_ghz": 20.0, "dl_freq_ghz": 20.0, "ul_freq_ghz": 30.0, "band_name": "Ka-Band HTS", "bandwidth_mhz": 200.0, "scs_khz": 60, "sat_dish_diameter_m": 2.4, "sat_aperture_eff": 0.68, "sat_tx_power_w": 150.0, "sat_obo_db": 2.5, "sat_noise_figure_db": 2.0, "payload_type": "transparent"}
    if orbit_type == "MEO":
        return {"freq_ghz": 20.0, "dl_freq_ghz": 20.0, "ul_freq_ghz": 30.0, "band_name": "Ka-Band MEO", "bandwidth_mhz": 100.0, "scs_khz": 60, "sat_dish_diameter_m": 1.2, "sat_aperture_eff": 0.65, "sat_tx_power_w": 80.0, "sat_obo_db": 2.0, "sat_noise_figure_db": 2.2, "payload_type": "transparent"}
    return {"freq_ghz": 2.0, "dl_freq_ghz": 2.17, "ul_freq_ghz": 1.98, "band_name": "S-Band (n256)", "bandwidth_mhz": 30.0, "scs_khz": 15, "sat_dish_diameter_m": 2.0, "sat_aperture_eff": 0.65, "sat_tx_power_w": 50.0, "sat_obo_db": 2.0, "sat_noise_figure_db": 2.5, "payload_type": "transparent"}


def get_live_constellation(ue_lat: float = 28.61, ue_lon: float = 77.21) -> list[dict[str, Any]]:
    """Fetch real LEO, MEO, and GEO satellites from CelesTrak and propagate them to current UTC via SGP4."""
    now = datetime.now(timezone.utc)

    leo_pool = _fetch_group("iridium-NEXT")[:4] + _fetch_group("oneweb")[:3]
    ses_pool = [g for g in _fetch_group("ses") if float(g.get("MEAN_MOTION", 0)) > 2.5][:3]
    galileo_pool = _fetch_group("galileo")[:3]
    meo_pool = ses_pool + galileo_pool
    geo_pool = [
        g for g in _fetch_group("geo")
        if any(k in g["OBJECT_NAME"].upper() for k in ("INMARSAT", "VIASAT", "GSAT", "INTELSAT", "ECHOSTAR"))
    ][:6]

    results: list[dict[str, Any]] = []
    for gp in leo_pool + meo_pool + geo_pool:
        prop = propagate_gp_at(gp, now, ue_lat, ue_lon)
        if not prop:
            continue
        orbit_type = _classify_orbit(prop["altitude_km"])
        rf = _infer_rf_profile(prop["name"], orbit_type)
        results.append({
            "id": str(prop["norad_id"]),
            "orbit_type": orbit_type,
            "source": "CelesTrak GP + SGP4",
            "gp": gp,
            **prop,
            **rf,
        })

    return results


def get_handover_pool(orbit_scope: str = "LEO", ue_lat: float = 28.61, ue_lon: float = 77.21) -> list[dict[str, Any]]:
    """Return a rich real-satellite pool from CelesTrak GP groups so handover simulations see real continuous passes."""
    now = datetime.now(timezone.utc)
    gps: list[dict[str, Any]] = []

    if orbit_scope in ("LEO", "ALL"):
        iridium = _fetch_group("iridium-NEXT")
        oneweb = _fetch_group("oneweb")
        # Sample OneWeb across orbital planes + full Iridium-NEXT constellation
        step_ow = max(1, len(oneweb) // 30)
        gps.extend(iridium + oneweb[::step_ow][:30])
    if orbit_scope in ("MEO", "ALL"):
        ses = [g for g in _fetch_group("ses") if float(g.get("MEAN_MOTION", 0)) > 2.5]
        galileo = _fetch_group("galileo")
        gps.extend(ses + galileo[:18])
    if orbit_scope in ("GEO", "ALL"):
        geo = [
            g for g in _fetch_group("geo")
            if any(k in g["OBJECT_NAME"].upper() for k in ("INMARSAT", "VIASAT", "GSAT", "INTELSAT", "ECHOSTAR"))
        ][:10]
        gps.extend(geo)

    results: list[dict[str, Any]] = []
    seen: set[int] = set()
    for gp in gps:
        norad = int(gp["NORAD_CAT_ID"])
        if norad in seen:
            continue
        seen.add(norad)
        prop = propagate_gp_at(gp, now, ue_lat, ue_lon)
        if not prop:
            continue
        orbit_type = _classify_orbit(prop["altitude_km"])
        rf = _infer_rf_profile(prop["name"], orbit_type)
        results.append({
            "id": str(prop["norad_id"]),
            "orbit_type": orbit_type,
            "source": "CelesTrak GP + SGP4",
            "gp": gp,
            **prop,
            **rf,
        })
    return results


def propagate_live_pass(norad_id: int, ue_lat: float, ue_lon: float, horizon_min: int = 90) -> dict[str, Any] | None:
    """Propagate a real satellite by NORAD ID over the next horizon_min minutes using SGP4."""
    live = get_live_constellation(ue_lat, ue_lon)
    match = next((s for s in live if s["norad_id"] == norad_id), None)
    if not match:
        return None

    now = datetime.now(timezone.utc)
    gp = match["gp"]
    freq_hz = match["freq_ghz"] * 1e9
    step_min = 2 if match["orbit_type"] == "LEO" else 5

    points = []
    max_el = -90.0
    visible_steps = 0
    for m in range(0, horizon_min + 1, step_min):
        dt = now + timedelta(minutes=m)
        prop = propagate_gp_at(gp, dt, ue_lat, ue_lon)
        if not prop:
            continue
        max_el = max(max_el, prop["elevation_deg"])
        if prop["elevation_deg"] >= 10.0:
            visible_steps += 1
        # Real relativistic/classical Doppler from SGP4 range-rate: fd = -fc * (v_r / c)
        doppler_khz = -(freq_hz * prop["range_rate_km_s"] / 299792.458) / 1000.0
        rtt_ms = (prop["slant_range_km"] / 299792.458) * 1000.0 * (4.0 if match["payload_type"] == "transparent" else 2.0)
        points.append({
            "t_sec": m * 60,
            "utc": dt.strftime("%H:%M"),
            "elevation_deg": prop["elevation_deg"],
            "azimuth_deg": prop["azimuth_deg"],
            "slant_range_km": prop["slant_range_km"],
            "doppler_khz": round(doppler_khz, 2),
            "rtt_ms": round(rtt_ms, 2),
            "visible": prop["elevation_deg"] >= 10.0,
        })

    return {
        "norad_id": norad_id,
        "name": match["name"],
        "orbit_type": match["orbit_type"],
        "pass_duration_sec": visible_steps * step_min * 60,
        "max_elevation_deg": round(max_el, 1),
        "handover_events": 0 if match["orbit_type"] == "GEO" else max(1, visible_steps // 4),
        "points": points,
    }
