"""Unit and API tests for 5G NTN RF Planner."""

from __future__ import annotations

import sys
from pathlib import Path

from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from main import app  # noqa: E402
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

