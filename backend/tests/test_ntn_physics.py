"""Unit and API tests for 5G NTN RF Planner."""

from __future__ import annotations

import sys
from pathlib import Path

from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from main import app  # noqa: E402
from handover import _run_policy  # noqa: E402
from ntn_physics import compute_geometry, compute_link_budget, run_3gpp_validation  # noqa: E402

client = TestClient(app)


def test_leo_vs_geo_delay_and_fspl():
    """GEO must have much larger slant range, FSPL, and delay than LEO."""
    leo = compute_link_budget({"altitude_km": 600.0, "elevation_deg": 30.0, "freq_ghz": 2.0})
    geo = compute_link_budget({"altitude_km": 35786.0, "elevation_deg": 30.0, "freq_ghz": 2.0})
    assert geo["geometry"]["slant_range_km"] > leo["geometry"]["slant_range_km"] * 20
    assert geo["losses"]["fspl_db"] > leo["losses"]["fspl_db"] + 25.0
    assert geo["timing_and_doppler"]["one_way_delay_ms"] > 120.0
    assert leo["timing_and_doppler"]["one_way_delay_ms"] < 5.0


def test_elevation_improves_margin():
    """Higher elevation should reduce slant range and improve DL SINR."""
    low_el = compute_link_budget({"altitude_km": 600.0, "elevation_deg": 10.0, "freq_ghz": 2.0})
    high_el = compute_link_budget({"altitude_km": 600.0, "elevation_deg": 75.0, "freq_ghz": 2.0})
    assert high_el["geometry"]["slant_range_km"] < low_el["geometry"]["slant_range_km"]
    assert high_el["downlink"]["sinr_db"] > low_el["downlink"]["sinr_db"]


def test_geometry_zenith_equals_altitude():
    """At 90 deg elevation, slant range must equal orbital altitude."""
    geom = compute_geometry(altitude_km=8062.0, elevation_deg=90.0)
    assert abs(geom["slant_range_km"] - 8062.0) < 0.05


def test_3gpp_validation_cases_pass():
    """Built-in 3GPP TR 38.821 reference cases should stay within tolerance."""
    cases = run_3gpp_validation()
    assert len(cases) == 3
    assert all(c["within_tolerance"] for c in cases)


def test_api_endpoints():
    """FastAPI endpoints should return 200 with expected structure."""
    assert client.get("/api/health").status_code == 200
    presets = client.get("/api/presets").json()
    assert set(presets["orbit_layers"].keys()) == {"LEO", "MEO", "GEO"}

    constellation = client.get("/api/constellation").json()
    assert len(constellation["satellites"]) >= 6

    ev = client.post("/api/evaluate", json={"altitude_km": 600.0, "elevation_deg": 30.0}).json()
    assert "verdict" in ev and "nr_channels" in ev and len(ev["nr_channels"]) == 6

    sw = client.post("/api/sweeps", json={"altitude_km": 600.0}).json()
    assert len(sw["elevation_sweep"]) == 10
    assert len(sw["altitude_sweep"]) == 9


def test_handover_policies_on_crossing_passes():
    """A3, Elevation CHO, and Ephemeris CHO should all hand over cleanly when Sat-A sets and Sat-B rises."""
    t_steps = [0, 30, 60, 90, 120]
    utc_labels = ["10:00", "10:00", "10:01", "10:01", "10:02"]
    matrix = {
        0: [
            {"norad_id": 1, "name": "SAT-A", "orbit_type": "LEO", "elevation_deg": 45.0, "slant_range_km": 800.0, "dl_snr_db": 14.0, "rtt_ms": 10.0, "visible": True},
            {"norad_id": 2, "name": "SAT-B", "orbit_type": "LEO", "elevation_deg": 8.0, "slant_range_km": 1700.0, "dl_snr_db": -99.0, "rtt_ms": 0.0, "visible": False},
        ],
        1: [
            {"norad_id": 1, "name": "SAT-A", "orbit_type": "LEO", "elevation_deg": 25.0, "slant_range_km": 1100.0, "dl_snr_db": 10.0, "rtt_ms": 12.0, "visible": True},
            {"norad_id": 2, "name": "SAT-B", "orbit_type": "LEO", "elevation_deg": 22.0, "slant_range_km": 1150.0, "dl_snr_db": 9.5, "rtt_ms": 12.5, "visible": True},
        ],
        2: [
            {"norad_id": 1, "name": "SAT-A", "orbit_type": "LEO", "elevation_deg": 13.0, "slant_range_km": 1450.0, "dl_snr_db": 6.0, "rtt_ms": 14.5, "visible": True},
            {"norad_id": 2, "name": "SAT-B", "orbit_type": "LEO", "elevation_deg": 35.0, "slant_range_km": 900.0, "dl_snr_db": 12.5, "rtt_ms": 11.0, "visible": True},
        ],
        3: [
            {"norad_id": 1, "name": "SAT-A", "orbit_type": "LEO", "elevation_deg": 8.0, "slant_range_km": 1700.0, "dl_snr_db": -99.0, "rtt_ms": 0.0, "visible": False},
            {"norad_id": 2, "name": "SAT-B", "orbit_type": "LEO", "elevation_deg": 48.0, "slant_range_km": 780.0, "dl_snr_db": 15.0, "rtt_ms": 10.0, "visible": True},
        ],
        4: [
            {"norad_id": 1, "name": "SAT-A", "orbit_type": "LEO", "elevation_deg": 5.0, "slant_range_km": 1900.0, "dl_snr_db": -99.0, "rtt_ms": 0.0, "visible": False},
            {"norad_id": 2, "name": "SAT-B", "orbit_type": "LEO", "elevation_deg": 55.0, "slant_range_km": 720.0, "dl_snr_db": 16.0, "rtt_ms": 9.5, "visible": True},
        ],
    }

    for mode in ("a3_measurement", "elevation_cho", "ephemeris_cho"):
        res = _run_policy(
            t_steps=t_steps,
            utc_labels=utc_labels,
            matrix=matrix,
            mode=mode,
            step_sec=30,
            hysteresis_db=2.0,
            ttt_sec=30,
            elev_threshold_deg=15.0,
            elev_margin_deg=5.0,
            ephemeris_lead_sec=60,
        )
        assert res["summary"]["total_handovers"] == 1
        assert res["summary"]["ping_pong_count"] == 0
        assert res["summary"]["availability_pct"] == 100.0
        assert res["timeline"][-1]["serving_name"] == "SAT-B"

