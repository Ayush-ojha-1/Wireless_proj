"""FastAPI backend for the 5G NTN RF Planner."""

from __future__ import annotations

from typing import Any

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from celestrak_live import get_live_constellation, propagate_live_pass
from handover import simulate_live_handover
from ntn_physics import (
    compute_link_budget,
    compute_pass_timeline,
    compute_sweeps,
    run_3gpp_validation,
)
from presets import ENVIRONMENT_PRESETS, ORBIT_LAYERS, UE_PRESETS

app = FastAPI(title="5G NTN RF Planner API", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,     
    allow_methods=["*"],
    allow_headers=["*"],
)


class LinkScenarioRequest(BaseModel):
    orbit_type: str = Field(default="LEO")
    altitude_km: float = Field(default=600.0, ge=150.0, le=42000.0)
    elevation_deg: float = Field(default=30.0, ge=1.0, le=90.0)
    freq_ghz: float = Field(default=2.0, ge=0.4, le=50.0)
    dl_freq_ghz: float | None = Field(default=None, ge=0.4, le=50.0)
    ul_freq_ghz: float | None = Field(default=None, ge=0.4, le=50.0)
    bandwidth_mhz: float = Field(default=30.0, ge=0.18, le=500.0)
    ul_bandwidth_mhz: float | None = Field(default=None, ge=0.18, le=500.0)
    scs_khz: int = Field(default=15)
    sat_dish_diameter_m: float | None = Field(default=1.4, ge=0.1, le=25.0)
    sat_aperture_eff: float = Field(default=0.65, ge=0.3, le=0.85)
    sat_tx_power_w: float = Field(default=50.0, ge=0.5, le=5000.0)
    sat_obo_db: float = Field(default=2.0, ge=0.0, le=10.0)
    sat_noise_figure_db: float = Field(default=2.5, ge=0.5, le=10.0)
    sat_eirp_dbw: float | None = None
    sat_gt_db_k: float | None = None
    beamwidth_deg: float | None = Field(default=None, ge=0.1, le=60.0)
    payload_type: str = Field(default="transparent")
    ue_preset: str = Field(default="handheld")
    env_preset: str = Field(default="rural_los")
    ue_tx_power_dbm: float | None = None
    ue_ant_gain_dbi: float | None = None
    ue_noise_figure_db: float | None = None
    rain_rate_mm_hr: float | None = None
    clutter_loss_db: float | None = None
    shadow_margin_db: float | None = None
    interference_margin_db: float = Field(default=1.0, ge=0.0, le=15.0)
    min_elevation_deg: float = Field(default=10.0, ge=5.0, le=45.0)
    norad_id: int | None = None
    ue_lat: float = Field(default=28.61, ge=-90.0, le=90.0)
    ue_lon: float = Field(default=77.21, ge=-180.0, le=180.0)


class HandoverRequest(LinkScenarioRequest):
    trigger_mode: str = Field(default="a3_measurement")
    orbit_scope: str = Field(default="SAME")
    horizon_min: int = Field(default=90, ge=30, le=240)
    step_sec: int = Field(default=30, ge=10, le=120)
    hysteresis_db: float = Field(default=2.0, ge=0.0, le=10.0)
    ttt_sec: int = Field(default=30, ge=0, le=180)
    elev_threshold_deg: float = Field(default=15.0, ge=5.0, le=45.0)
    elev_margin_deg: float = Field(default=5.0, ge=0.0, le=20.0)
    ephemeris_lead_sec: int = Field(default=60, ge=0, le=300)


def _clean_payload(req: LinkScenarioRequest) -> dict[str, Any]:
    return {k: v for k, v in req.model_dump().items() if v is not None}


@app.get("/api/health")
def health() -> dict[str, str]:
    """Health check endpoint."""
    return {"status": "ok", "service": "ntn-rf-planner"}


@app.get("/api/presets")
def get_presets() -> dict[str, Any]:
    """Return orbit layers, UE presets, and environment presets."""
    return {
        "orbit_layers": ORBIT_LAYERS,
        "ue_presets": UE_PRESETS,
        "environment_presets": ENVIRONMENT_PRESETS,
    }


@app.get("/api/constellation")
def get_constellation(
    ue_lat: float = 28.61,
    ue_lon: float = 77.21,
    ue_preset: str = "handheld",
    env_preset: str = "rural_los",
) -> dict[str, Any]:
    """Fetch live LEO, MEO, and GEO satellites from CelesTrak and propagate via SGP4."""
    try:
        live_sats = get_live_constellation(ue_lat=ue_lat, ue_lon=ue_lon)
    except Exception as exc:
        raise HTTPException(status_code=503, detail=f"CelesTrak live feed unavailable: {exc}") from exc

    items = []
    for sat in live_sats:
        # Use real elevation if satellite is above 5 deg, otherwise evaluate at min 10 deg reference
        eval_el = sat["elevation_deg"] if sat["elevation_deg"] >= 5.0 else 10.0
        eval_res = compute_link_budget({**sat, "elevation_deg": eval_el, "ue_preset": ue_preset, "env_preset": env_preset})
        sat_clean = {k: v for k, v in sat.items() if k != "gp"}
        items.append({**sat_clean, "evaluation": eval_res})
    return {"orbit_layers": ORBIT_LAYERS, "source": "CelesTrak GP + SGP4", "satellites": items}


@app.post("/api/evaluate")
def evaluate_link(req: LinkScenarioRequest) -> dict[str, Any]:
    """Run full DL/UL link budget, NR channel checks, timing, and Doppler analysis."""
    return compute_link_budget(_clean_payload(req))


@app.post("/api/sweeps")
def evaluate_sweeps(req: LinkScenarioRequest) -> dict[str, Any]:
    """Compute elevation and altitude sweeps for charts."""
    return compute_sweeps(_clean_payload(req))


@app.post("/api/pass")
def evaluate_pass(req: LinkScenarioRequest) -> dict[str, Any]:
    """Simulate satellite overhead pass timeline using live SGP4 when norad_id is set."""
    if req.norad_id:
        live_pass = propagate_live_pass(req.norad_id, req.ue_lat, req.ue_lon)
        if live_pass:
            return live_pass
    return compute_pass_timeline(_clean_payload(req))


@app.post("/api/handover")
def evaluate_handover(req: HandoverRequest) -> dict[str, Any]:
    """Simulate multi-satellite NTN handover over live CelesTrak SGP4 trajectories."""
    try:
        return simulate_live_handover(
            scenario=_clean_payload(req),
            trigger_mode=req.trigger_mode,
            orbit_scope=req.orbit_scope,
            horizon_min=req.horizon_min,
            step_sec=req.step_sec,
            hysteresis_db=req.hysteresis_db,
            ttt_sec=req.ttt_sec,
            elev_threshold_deg=req.elev_threshold_deg,
            elev_margin_deg=req.elev_margin_deg,
            ephemeris_lead_sec=req.ephemeris_lead_sec,
        )
    except Exception as exc:
        raise HTTPException(status_code=503, detail=f"Handover simulation unavailable: {exc}") from exc


@app.get("/api/validation")
def validation_cases() -> dict[str, Any]:
    """Return 3GPP TR 38.821 reference case validation results."""
    return {"cases": run_3gpp_validation()}

