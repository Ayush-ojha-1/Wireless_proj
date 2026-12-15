# 5G NTN RF Planner

Web-based **5G Non-Terrestrial Network (NTN) RF Planning & Link Budget Studio** built with **FastAPI + NumPy + SGP4** and **React + Three.js**.

## Features
- **3D Orbit Globe (LEO / MEO / GEO):** Live CelesTrak GP + SGP4 propagation of real LEO, MEO, and GEO satellites around NASA Blue Marble Earth, with 2K Solar System planetary textures and high-detail 3D spacecraft models.
- **Link Budget & Verdict:** Full Downlink & Uplink budgets (EIRP, FSPL, ITU-R P.676 gaseous loss, ITU-R P.618 rain loss, scintillation, clutter, shadow margin, G/T, SNR/SINR, MAPL, MCS, throughput), Pass/Fail verdict, and weaker-link diagnosis.
- **NR Channels & Sweeps:** `SSB`, `PDCCH`, `PDSCH`, `PRACH`, `PUCCH`, `PUSCH` evaluation plus Elevation ($5^\circ–90^\circ$) and Altitude ($\text{LEO} \to \text{MEO} \to \text{GEO}$) sweeps.
- **Passes & Timing:** Real SGP4 overhead pass timelines, Doppler S-curves, RTT, and Release-17/18 Timing Advance / $K_{\text{offset}}$.
- **3GPP Validation & Exports:** Cross-checks against 3GPP TR 38.821 reference cases plus CSV, JSON, and GeoJSON exports.

## Quick Start

### 1. Backend (FastAPI)
```bash
cd backend
pip install -r requirements.txt
python -m uvicorn main:app --host 127.0.0.1 --port 8000
```

### 2. Frontend (React + Vite)
```bash
cd frontend
npm install
npm run dev
```
Open `http://localhost:5173` in your browser.

