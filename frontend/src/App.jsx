import React, { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Award,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Compass,
  Eye,
  EyeOff,
  Globe,
  Orbit,
  Radio,
  RotateCw,
  Satellite,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { api } from './api';
import Globe3D, { ORBIT_TIERS } from './components/Globe3D';
import LinkBudgetView from './views/LinkBudgetView';
import ChannelsSweepsView from './views/ChannelsSweepsView';
import PassesTimingView from './views/PassesTimingView';
import ValidationView from './views/ValidationView';

function downloadFile(filename, content, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export default function App() {
  const [currentView, setCurrentView] = useState('HOME');
  const [apiOnline, setApiOnline] = useState(true);
  const [utcTime, setUtcTime] = useState('');

  const [presets, setPresets] = useState(null);
  const [constellation, setConstellation] = useState([]);
  const [selectedSatId, setSelectedSatId] = useState(null);
  const [ueCoords, setUeCoords] = useState({ lat: 28.61, lon: 77.21 });

  const [filterOrbit, setFilterOrbit] = useState('ALL');
  const [showOrbits, setShowOrbits] = useState(true);
  const [autoRotate, setAutoRotate] = useState(true);
  const [showLeftPanel, setShowLeftPanel] = useState(true);
  const [cameraMode, setCameraMode] = useState('EARTH');

  const [scenario, setScenario] = useState({
    orbit_type: 'LEO',
    altitude_km: 780,
    elevation_deg: 30,
    freq_ghz: 2.0,
    dl_freq_ghz: 2.0,
    ul_freq_ghz: 1.98,
    bandwidth_mhz: 30,
    scs_khz: 15,
    sat_dish_diameter_m: 1.4,
    sat_aperture_eff: 0.65,
    sat_tx_power_w: 50,
    sat_obo_db: 2.0,
    sat_noise_figure_db: 2.5,
    payload_type: 'transparent',
    ue_preset: 'handheld',
    env_preset: 'rural_los',
    min_elevation_deg: 10,
    norad_id: null,
    ue_lat: 28.61,
    ue_lon: 77.21,
  });

  const [evaluation, setEvaluation] = useState(null);
  const [sweeps, setSweeps] = useState(null);
  const [passData, setPassData] = useState(null);
  const [validationCases, setValidationCases] = useState([]);

  useEffect(() => {
    const updateTime = () => setUtcTime(new Date().toUTCString().replace('GMT', 'UTC'));
    updateTime();
    const interval = setInterval(updateTime, 1000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    Promise.all([
      api.presets(),
      api.constellation(ueCoords.lat, ueCoords.lon, scenario.ue_preset, scenario.env_preset),
      api.validation(),
    ])
      .then(([p, c, v]) => {
        setPresets(p);
        const sats = c.satellites || [];
        setConstellation(sats);
        setValidationCases(v.cases || []);
        setApiOnline(true);
        if (sats.length > 0 && !selectedSatId) {
          handleSelectSatellite(sats[0]);
        }
      })
      .catch(() => setApiOnline(false));
  }, [ueCoords.lat, ueCoords.lon]);

  useEffect(() => {
    const timer = setTimeout(() => {
      Promise.all([api.evaluate(scenario), api.sweeps(scenario), api.passTimeline(scenario)])
        .then(([ev, sw, ps]) => {
          setEvaluation(ev);
          setSweeps(sw);
          setPassData(ps);
          setApiOnline(true);
        })
        .catch(() => setApiOnline(false));
    }, 80);
    return () => clearTimeout(timer);
  }, [scenario]);

  const handleSelectSatellite = (sat) => {
    if (!sat) {
      setSelectedSatId(null);
      return;
    }
    setSelectedSatId(sat.id);
    setScenario((prev) => ({
      ...prev,
      orbit_type: sat.orbit_type,
      altitude_km: sat.altitude_km,
      elevation_deg: sat.elevation_deg >= 5 ? sat.elevation_deg : 30,
      freq_ghz: sat.freq_ghz,
      dl_freq_ghz: sat.dl_freq_ghz ?? sat.freq_ghz,
      ul_freq_ghz: sat.ul_freq_ghz ?? sat.freq_ghz,
      bandwidth_mhz: sat.bandwidth_mhz,
      scs_khz: sat.scs_khz,
      sat_dish_diameter_m: sat.sat_dish_diameter_m ?? 1.4,
      sat_aperture_eff: sat.sat_aperture_eff ?? 0.65,
      sat_tx_power_w: sat.sat_tx_power_w ?? 50,
      sat_obo_db: sat.sat_obo_db ?? 2.0,
      sat_noise_figure_db: sat.sat_noise_figure_db ?? 2.5,
      payload_type: sat.payload_type,
      norad_id: sat.norad_id,
      ue_lat: ueCoords.lat,
      ue_lon: ueCoords.lon,
    }));
  };

  const selectedSat = selectedSatId ? constellation.find((s) => s.id === selectedSatId) || null : null;
  const filteredSatellites = constellation.filter((s) => filterOrbit === 'ALL' || s.orbit_type === filterOrbit);
  const orbitCounts = {
    LEO: constellation.filter((s) => s.orbit_type === 'LEO').length,
    MEO: constellation.filter((s) => s.orbit_type === 'MEO').length,
    GEO: constellation.filter((s) => s.orbit_type === 'GEO').length,
  };
  const verdictPass = evaluation?.verdict?.overall === 'PASS';
  const fleetTone = verdictPass ? '#10b981' : '#f97316';

  const handleExportJson = () => {
    downloadFile(
      `ntn-link-report-${scenario.orbit_type.toLowerCase()}.json`,
      JSON.stringify({ scenario, evaluation }, null, 2),
      'application/json'
    );
  };

  const handleExportCsv = () => {
    if (!evaluation) return;
    const rows = [
      ['Metric', 'Downlink', 'Uplink'],
      ['Status', evaluation.downlink.status, evaluation.uplink.status],
      ['SNR (dB)', evaluation.downlink.snr_db, evaluation.uplink.snr_db],
      ['SINR (dB)', evaluation.downlink.sinr_db, evaluation.uplink.sinr_db],
      ['Margin (dB)', evaluation.downlink.margin_db, evaluation.uplink.margin_db],
      ['MAPL (dB)', evaluation.downlink.mapl_db, evaluation.uplink.mapl_db],
      ['Throughput (Mbps)', evaluation.downlink.throughput_mbps, evaluation.uplink.throughput_mbps],
    ];
    downloadFile('ntn-link-budget.csv', rows.map((r) => r.join(',')).join('\n'), 'text/csv');
  };

  const handleExportGeoJson = () => {
    const radiusKm = evaluation?.geometry?.coverage_radius_km || 500;
    const geojson = {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          properties: {
            name: selectedSat?.name || scenario.orbit_type,
            orbit_type: scenario.orbit_type,
            altitude_km: scenario.altitude_km,
            coverage_radius_km: radiusKm,
          },
          geometry: { type: 'Point', coordinates: [77.21, 28.61] },
        },
      ],
    };
    downloadFile('ntn-coverage.geojson', JSON.stringify(geojson, null, 2), 'application/geo+json');
  };

  const navBtnStyle = (active) => ({
    display: 'flex',
    alignItems: 'center',
    gap: 6,
    background: active ? 'rgba(255, 255, 255, 0.12)' : 'transparent',
    border: active ? '1px solid rgba(255, 255, 255, 0.22)' : '1px solid transparent',
    color: active ? '#f8fafc' : '#94a3b8',
    padding: '6px 12px',
    borderRadius: 8,
    fontSize: 12,
    fontWeight: 600,
    cursor: 'pointer',
    transition: 'all 0.15s',
  });

  return (
    <div style={{ position: 'relative', width: '100vw', height: '100vh', overflow: 'hidden', background: '#030712' }}>
      {/* GLOBAL TOP NAVIGATION HEADER (Exact Orbitors Style) */}
      <header
        style={{
          position: 'absolute',
          top: 14,
          left: 20,
          right: 20,
          zIndex: 50,
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          padding: '10px 20px',
          background: 'rgba(8, 14, 28, 0.88)',
          backdropFilter: 'blur(16px)',
          border: '1px solid rgba(255, 255, 255, 0.08)',
          borderRadius: 14,
          boxShadow: '0 8px 30px rgba(0, 0, 0, 0.5)',
        }}
      >
        {/* Brand */}
        <div onClick={() => setCurrentView('HOME')} style={{ display: 'flex', alignItems: 'center', gap: 12, cursor: 'pointer' }}>
          <div
            style={{
              width: 36,
              height: 36,
              borderRadius: 9,
              background: '#0f172a',
              border: '1px solid rgba(255, 255, 255, 0.15)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              boxShadow: '0 2px 8px rgba(0, 0, 0, 0.4)',
            }}
          >
            <Satellite size={20} color="#ffffff" />
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ fontSize: 17, fontWeight: 800, letterSpacing: '0.08em', color: '#f8fafc' }}>
              NTN<span style={{ color: '#38bdf8' }}>PLANNER</span>
            </span>
            <span
              style={{
                fontSize: 9,
                fontWeight: 700,
                padding: '2px 5px',
                borderRadius: 4,
                background: 'rgba(255, 255, 255, 0.06)',
                color: '#94a3b8',
                border: '1px solid rgba(255, 255, 255, 0.12)',
              }}
            >
              MISSION CONTROL
            </span>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <button onClick={() => setCurrentView('HOME')} style={navBtnStyle(currentView === 'HOME')}>
            <Globe size={14} /> <span>3D Orbit Globe</span>
          </button>
          <button onClick={() => setCurrentView('LINK_BUDGET')} style={navBtnStyle(currentView === 'LINK_BUDGET')}>
            <Activity size={14} /> <span>Link Budget</span>
          </button>
          <button onClick={() => setCurrentView('CHANNELS')} style={navBtnStyle(currentView === 'CHANNELS')}>
            <Radio size={14} /> <span>NR Channels & Sweeps</span>
          </button>
          <button onClick={() => setCurrentView('PASSES')} style={navBtnStyle(currentView === 'PASSES')}>
            <Clock size={14} /> <span>Passes & Doppler</span>
          </button>
          <button onClick={() => setCurrentView('VALIDATION')} style={navBtnStyle(currentView === 'VALIDATION')}>
            <Award size={14} /> <span>3GPP Validation</span>
          </button>
        </div>

        {/* Status Pill & UTC Clock */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, color: '#94a3b8', fontSize: 11 }} className="mono">
          <span
            className="mono"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 5,
              fontSize: 10,
              fontWeight: 700,
              padding: '3px 8px',
              borderRadius: 999,
              color: apiOnline ? '#34d399' : '#f87171',
              border: `1px solid ${apiOnline ? '#34d39955' : '#f8717155'}`,
              background: apiOnline ? 'rgba(52,211,153,0.08)' : 'rgba(248,113,113,0.08)',
            }}
          >
            {apiOnline ? <Wifi size={11} /> : <WifiOff size={11} />}
            {apiOnline ? `CELESTRAK LIVE · ${constellation.length} SATS` : 'OFFLINE'}
          </span>
          <Clock size={13} color="#94a3b8" />
          <span>{utcTime || 'UTC 00:00:00'}</span>
        </div>
      </header>

      {/* VIEW 1: HOME PAGE (Orbitors Exact Layout + LEO/MEO/GEO Altitudes) */}
      {currentView === 'HOME' && (
        <div style={{ position: 'relative', width: '100%', height: '100%' }}>
          <div style={{ position: 'absolute', inset: 0, zIndex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <Globe3D
              satellites={constellation}
              selectedSatellite={selectedSat}
              onSelectSatellite={handleSelectSatellite}
              filterOrbit={filterOrbit}
              showOrbits={showOrbits}
              autoRotate={autoRotate}
              cameraMode={cameraMode}
            />
          </div>

          {/* Sub-bar right beneath header: All + Solar toggle + LEO / MEO / GEO Altitude Filters */}
          <div
            style={{
              position: 'absolute',
              top: 76,
              left: '50%',
              transform: 'translateX(-50%)',
              zIndex: 40,
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              padding: '6px 14px',
              background: 'rgba(8, 14, 28, 0.82)',
              backdropFilter: 'blur(12px)',
              border: '1px solid rgba(255, 255, 255, 0.08)',
              borderRadius: 10,
            }}
          >
            <button
              onClick={() => setFilterOrbit('ALL')}
              style={{
                background: filterOrbit === 'ALL' ? 'rgba(255, 255, 255, 0.15)' : 'rgba(255, 255, 255, 0.04)',
                border: filterOrbit === 'ALL' ? '1px solid #38bdf8' : '1px solid rgba(255, 255, 255, 0.08)',
                color: filterOrbit === 'ALL' ? '#f8fafc' : '#94a3b8',
                padding: '4px 10px',
                borderRadius: 6,
                fontSize: 11,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              All Orbits ({constellation.length})
            </button>

            <button
              onClick={() => setCameraMode(cameraMode === 'EARTH' ? 'SOLAR' : 'EARTH')}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 5,
                background: cameraMode === 'SOLAR' ? 'rgba(56, 189, 248, 0.2)' : 'rgba(255, 255, 255, 0.04)',
                border: cameraMode === 'SOLAR' ? '1px solid #38bdf8' : '1px solid rgba(255, 255, 255, 0.1)',
                color: cameraMode === 'SOLAR' ? '#38bdf8' : '#94a3b8',
                padding: '4px 10px',
                borderRadius: 6,
                fontSize: 11,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              <Orbit size={12} />
              <span>{cameraMode === 'SOLAR' ? 'Focus Earth Fleet' : 'Solar Planets View'}</span>
            </button>

            {['LEO', 'MEO', 'GEO'].map((tierKey) => {
              const tier = ORBIT_TIERS[tierKey];
              const active = filterOrbit === tierKey;
              return (
                <button
                  key={tierKey}
                  onClick={() => setFilterOrbit(tierKey)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 5,
                    background: active ? tier.badgeBg : 'rgba(255, 255, 255, 0.04)',
                    border: `1px solid ${active ? tier.border : 'rgba(255, 255, 255, 0.1)'}`,
                    color: tier.color,
                    padding: '4px 10px',
                    borderRadius: 6,
                    fontSize: 11,
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  <span style={{ width: 7, height: 7, borderRadius: '50%', background: tier.color }} />
                  {tier.label} · {tier.rangeLabel} ({orbitCounts[tierKey]})
                </button>
              );
            })}
          </div>

          {/* Left Panel Toggle Button */}
          <button
            onClick={() => setShowLeftPanel(!showLeftPanel)}
            style={{
              position: 'absolute',
              top: 92,
              left: showLeftPanel ? 336 : 20,
              zIndex: 35,
              background: 'rgba(8, 14, 28, 0.9)',
              border: '1px solid rgba(255, 255, 255, 0.15)',
              color: '#94a3b8',
              width: 32,
              height: 32,
              borderRadius: 8,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              transition: 'all 0.3s ease',
            }}
          >
            {showLeftPanel ? <ChevronLeft size={18} /> : <ChevronRight size={18} />}
          </button>

          {/* Left Floating Fleet Console (Exact Orbitors Style) */}
          <div
            style={{
              position: 'absolute',
              top: 92,
              left: 20,
              width: 300,
              maxHeight: 'calc(100vh - 170px)',
              zIndex: 30,
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
              overflowY: 'auto',
              transform: showLeftPanel ? 'translateX(0)' : 'translateX(-340px)',
              opacity: showLeftPanel ? 1 : 0,
              transition: 'all 0.3s cubic-bezier(0.16, 1, 0.3, 1)',
              pointerEvents: showLeftPanel ? 'auto' : 'none',
            }}
          >
            {/* Status Card */}
            <div className="glass-panel" style={{ padding: 16, borderLeft: `4px solid ${fleetTone}` }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
                <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.05em', color: '#94a3b8' }}>
                  NTN RF LINK STATUS
                </span>
                <span
                  style={{
                    fontSize: 10,
                    fontWeight: 700,
                    padding: '2px 6px',
                    borderRadius: 4,
                    background: `${fleetTone}33`,
                    color: fleetTone,
                    border: `1px solid ${fleetTone}66`,
                  }}
                >
                  {verdictPass ? 'LINK PASS' : 'MARGIN ALERT'}
                </span>
              </div>
              <div style={{ fontSize: 20, fontWeight: 800, color: '#f8fafc' }}>
                {scenario.orbit_type} <span style={{ fontSize: 13, fontWeight: 500, color: ORBIT_TIERS[scenario.orbit_type]?.color }}>
                  {scenario.altitude_km.toLocaleString()} km
                </span>
              </div>
              <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 2 }}>
                Weaker Link: {evaluation?.verdict?.weaker_link || '—'} ({evaluation?.verdict?.min_margin_db ?? '—'} dB)
              </div>
            </div>

            {/* Orbital Fleet List (LEO / MEO / GEO) */}
            <div className="glass-panel" style={{ padding: 12 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10, padding: '0 4px' }}>
                <span style={{ fontSize: 11, fontWeight: 700, color: '#94a3b8' }}>
                  ORBITAL FLEET ({filteredSatellites.length})
                </span>
                <span style={{ fontSize: 10, color: '#64748b' }}>Click to focus</span>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {filteredSatellites.map((sat) => {
                  const isSelected = selectedSat && selectedSat.id === sat.id;
                  const tier = ORBIT_TIERS[sat.orbit_type] || ORBIT_TIERS.LEO;
                  return (
                    <div
                      key={sat.id}
                      onClick={() => handleSelectSatellite(sat)}
                      className="glass-panel-interactive"
                      style={{
                        padding: '8px 10px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        borderColor: isSelected ? 'rgba(255, 255, 255, 0.3)' : 'rgba(255, 255, 255, 0.08)',
                        background: isSelected ? 'rgba(255, 255, 255, 0.08)' : 'rgba(13, 22, 42, 0.65)',
                        boxShadow: 'none',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <span style={{ width: 8, height: 8, borderRadius: '50%', backgroundColor: tier.color }} />
                        <div>
                          <div style={{ fontSize: 12, fontWeight: 700, color: '#f8fafc' }}>{sat.name}</div>
                          <div style={{ fontSize: 10, color: '#94a3b8' }} className="mono">
                            {sat.altitude_km.toLocaleString()} km • {sat.freq_ghz} GHz
                          </div>
                        </div>
                      </div>
                      <span
                        style={{
                          fontSize: 9,
                          fontWeight: 700,
                          padding: '2px 5px',
                          borderRadius: 3,
                          color: tier.color,
                          background: 'rgba(0, 0, 0, 0.3)',
                          border: `1px solid ${tier.border}`,
                        }}
                      >
                        {sat.orbit_type}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Scenario Parameters */}
            {presets && (
              <div className="glass-panel" style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
                <span style={{ fontSize: 11, fontWeight: 700, color: '#94a3b8' }}>RF SCENARIO</span>
                <select
                  className="ntn-select"
                  value={scenario.ue_preset}
                  onChange={(e) => setScenario((p) => ({ ...p, ue_preset: e.target.value }))}
                >
                  {Object.values(presets.ue_presets).map((u) => (
                    <option key={u.id} value={u.id}>{u.name}</option>
                  ))}
                </select>
                <select
                  className="ntn-select"
                  value={scenario.env_preset}
                  onChange={(e) => setScenario((p) => ({ ...p, env_preset: e.target.value }))}
                >
                  {Object.values(presets.environment_presets).map((env) => (
                    <option key={env.id} value={env.id}>{env.name}</option>
                  ))}
                </select>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                  <div>
                    <div style={{ fontSize: 10, color: '#94a3b8', marginBottom: 2 }}>UE Lat (°)</div>
                    <input
                      className="ntn-input"
                      type="number"
                      step="0.1"
                      value={ueCoords.lat}
                      onChange={(e) => setUeCoords((c) => ({ ...c, lat: Number(e.target.value) || 0 }))}
                    />
                  </div>
                  <div>
                    <div style={{ fontSize: 10, color: '#94a3b8', marginBottom: 2 }}>UE Lon (°)</div>
                    <input
                      className="ntn-input"
                      type="number"
                      step="0.1"
                      value={ueCoords.lon}
                      onChange={(e) => setUeCoords((c) => ({ ...c, lon: Number(e.target.value) || 0 }))}
                    />
                  </div>
                </div>
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, marginBottom: 2 }}>
                    <span style={{ color: '#94a3b8' }}>Elevation</span>
                    <span className="mono" style={{ color: '#38bdf8' }}>{scenario.elevation_deg}°</span>
                  </div>
                  <input
                    type="range"
                    min="5"
                    max="90"
                    value={scenario.elevation_deg}
                    onChange={(e) => setScenario((p) => ({ ...p, elevation_deg: Number(e.target.value) }))}
                    style={{ width: '100%' }}
                  />
                </div>

                {/* Satellite Dish & Transponder Controls */}
                <div style={{ borderTop: '1px solid rgba(255,255,255,0.08)', paddingTop: 8, marginTop: 2, display: 'flex', flexDirection: 'column', gap: 7 }}>
                  <span style={{ fontSize: 10, fontWeight: 700, color: '#38bdf8' }}>DISH & TRANSPONDER</span>
                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, marginBottom: 2 }}>
                      <span style={{ color: '#94a3b8' }}>Sat Dish Size</span>
                      <span className="mono" style={{ color: '#f8fafc' }}>{scenario.sat_dish_diameter_m} m</span>
                    </div>
                    <input
                      type="range"
                      min="0.2"
                      max="10.0"
                      step="0.1"
                      value={scenario.sat_dish_diameter_m}
                      onChange={(e) => setScenario((p) => ({ ...p, sat_dish_diameter_m: Number(e.target.value) }))}
                      style={{ width: '100%' }}
                    />
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                    <div>
                      <div style={{ fontSize: 10, color: '#94a3b8', marginBottom: 2 }}>DL Freq (GHz)</div>
                      <input
                        className="ntn-input"
                        type="number"
                        step="0.1"
                        min="0.4"
                        max="50"
                        value={scenario.dl_freq_ghz}
                        onChange={(e) => setScenario((p) => ({ ...p, dl_freq_ghz: Number(e.target.value) || 2.0 }))}
                      />
                    </div>
                    <div>
                      <div style={{ fontSize: 10, color: '#94a3b8', marginBottom: 2 }}>UL Freq (GHz)</div>
                      <input
                        className="ntn-input"
                        type="number"
                        step="0.1"
                        min="0.4"
                        max="50"
                        value={scenario.ul_freq_ghz}
                        onChange={(e) => setScenario((p) => ({ ...p, ul_freq_ghz: Number(e.target.value) || 2.0 }))}
                      />
                    </div>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                    <div>
                      <div style={{ fontSize: 10, color: '#94a3b8', marginBottom: 2 }}>Transponder (MHz)</div>
                      <input
                        className="ntn-input"
                        type="number"
                        step="5"
                        min="1"
                        max="500"
                        value={scenario.bandwidth_mhz}
                        onChange={(e) => setScenario((p) => ({ ...p, bandwidth_mhz: Number(e.target.value) || 30 }))}
                      />
                    </div>
                    <div>
                      <div style={{ fontSize: 10, color: '#94a3b8', marginBottom: 2 }}>HPA Power (W)</div>
                      <input
                        className="ntn-input"
                        type="number"
                        step="5"
                        min="1"
                        max="2000"
                        value={scenario.sat_tx_power_w}
                        onChange={(e) => setScenario((p) => ({ ...p, sat_tx_power_w: Number(e.target.value) || 50 }))}
                      />
                    </div>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                    <div>
                      <div style={{ fontSize: 10, color: '#94a3b8', marginBottom: 2 }}>SCS (kHz)</div>
                      <select
                        className="ntn-select"
                        value={scenario.scs_khz}
                        onChange={(e) => setScenario((p) => ({ ...p, scs_khz: Number(e.target.value) }))}
                      >
                        {[15, 30, 60, 120].map((s) => (
                          <option key={s} value={s}>{s} kHz</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <div style={{ fontSize: 10, color: '#94a3b8', marginBottom: 2 }}>Payload</div>
                      <select
                        className="ntn-select"
                        value={scenario.payload_type}
                        onChange={(e) => setScenario((p) => ({ ...p, payload_type: e.target.value }))}
                      >
                        <option value="transparent">Transparent</option>
                        <option value="regenerative">Regenerative</option>
                      </select>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Right Floating Detailed Inspection Panel (Exact Orbitors Style) */}
          {selectedSat && evaluation && (
            <div
              className="glass-panel"
              style={{
                position: 'absolute',
                top: 92,
                right: 20,
                width: 330,
                zIndex: 30,
                padding: 18,
                borderTop: `4px solid ${ORBIT_TIERS[selectedSat.orbit_type]?.color || '#38bdf8'}`,
                boxShadow: '0 15px 35px rgba(0, 0, 0, 0.6)',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 12 }}>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <h3 style={{ fontSize: 16, fontWeight: 800, color: '#f8fafc', margin: 0 }}>{selectedSat.name}</h3>
                    <span
                      style={{
                        fontSize: 9,
                        fontWeight: 700,
                        padding: '2px 6px',
                        borderRadius: 4,
                        color: '#ffffff',
                        background: ORBIT_TIERS[selectedSat.orbit_type]?.color || '#38bdf8',
                      }}
                    >
                      {selectedSat.orbit_type}
                    </span>
                  </div>
                  <p style={{ fontSize: 11, color: '#94a3b8', marginTop: 2 }}>
                    NORAD #{selectedSat.norad_id} • {selectedSat.band_name} • {selectedSat.velocity_km_s} km/s
                  </p>
                  <p className="mono" style={{ fontSize: 10, color: '#64748b', marginTop: 2 }}>
                    Sub-Sat: {selectedSat.sub_lat_deg}°, {selectedSat.sub_lon_deg}° • El: {selectedSat.elevation_deg}° Az: {selectedSat.azimuth_deg}°
                  </p>
                </div>
                <button
                  onClick={() => handleSelectSatellite(null)}
                  style={{ background: 'transparent', border: 'none', color: '#64748b', cursor: 'pointer', padding: 4 }}
                >
                  <X size={16} />
                </button>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 8, marginBottom: 12 }}>
                <div style={{ background: 'rgba(0,0,0,0.3)', padding: '8px 10px', borderRadius: 6 }}>
                  <div style={{ fontSize: 10, color: '#64748b' }}>Orbital Altitude</div>
                  <div style={{ fontSize: 14, fontWeight: 700, color: '#f8fafc', marginTop: 1 }} className="mono">
                    {selectedSat.altitude_km.toLocaleString()} km
                  </div>
                </div>
                <div style={{ background: 'rgba(0,0,0,0.3)', padding: '8px 10px', borderRadius: 6 }}>
                  <div style={{ fontSize: 10, color: '#64748b' }}>Slant Range</div>
                  <div style={{ fontSize: 14, fontWeight: 700, color: '#f8fafc', marginTop: 1 }} className="mono">
                    {evaluation.geometry.slant_range_km.toLocaleString()} km
                  </div>
                </div>
                <div style={{ background: 'rgba(0,0,0,0.3)', padding: '8px 10px', borderRadius: 6 }}>
                  <div style={{ fontSize: 10, color: '#64748b' }}>One-Way Delay</div>
                  <div style={{ fontSize: 14, fontWeight: 700, color: '#f8fafc', marginTop: 1 }} className="mono">
                    {evaluation.timing_and_doppler.one_way_delay_ms} ms
                  </div>
                </div>
                <div style={{ background: 'rgba(0,0,0,0.3)', padding: '8px 10px', borderRadius: 6 }}>
                  <div style={{ fontSize: 10, color: '#64748b' }}>Max Doppler</div>
                  <div style={{ fontSize: 14, fontWeight: 700, color: '#f8fafc', marginTop: 1 }} className="mono">
                    ±{evaluation.timing_and_doppler.max_doppler_khz} kHz
                  </div>
                </div>
              </div>

              <div
                style={{
                  background: verdictPass ? 'rgba(16, 185, 129, 0.12)' : 'rgba(249, 115, 22, 0.12)',
                  border: `1px solid ${verdictPass ? 'rgba(16, 185, 129, 0.45)' : 'rgba(249, 115, 22, 0.45)'}`,
                  borderRadius: 8,
                  padding: 12,
                  marginBottom: 12,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                  {verdictPass ? <CheckCircle2 size={14} color="#10b981" /> : <AlertTriangle size={14} color="#f97316" />}
                  <span style={{ fontSize: 10, fontWeight: 700, color: verdictPass ? '#10b981' : '#f97316' }}>
                    LINK VERDICT: {evaluation.verdict.overall} (WEAKER: {evaluation.verdict.weaker_link})
                  </span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 6, fontSize: 11 }}>
                  <span style={{ color: '#94a3b8' }}>DL SINR / Rate:</span>
                  <span className="mono" style={{ fontWeight: 700, color: '#38bdf8' }}>
                    {evaluation.downlink.sinr_db} dB · {evaluation.downlink.throughput_mbps} Mbps
                  </span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 3, fontSize: 11 }}>
                  <span style={{ color: '#94a3b8' }}>UL SINR / Rate:</span>
                  <span className="mono" style={{ fontWeight: 700, color: '#f59e0b' }}>
                    {evaluation.uplink.sinr_db} dB · {evaluation.uplink.throughput_mbps} Mbps
                  </span>
                </div>
              </div>

              {evaluation.hardware?.dish_diameter_m && (
                <div className="mono" style={{ fontSize: 10, color: '#94a3b8', background: 'rgba(0,0,0,0.28)', padding: '6px 9px', borderRadius: 6, marginBottom: 10 }}>
                  Dish {evaluation.hardware.dish_diameter_m}m → Gain {evaluation.hardware.sat_gain_dl_dbi}/{evaluation.hardware.sat_gain_ul_dbi} dBi · Beam {evaluation.hardware.beamwidth_dl_deg}° · EIRP {evaluation.hardware.eirp_dbw} dBW
                </div>
              )}

              {evaluation.diagnostics?.length > 0 && (
                <div
                  onClick={() => setCurrentView('LINK_BUDGET')}
                  style={{
                    cursor: 'pointer',
                    fontSize: 11,
                    padding: '8px 10px',
                    borderRadius: 7,
                    marginBottom: 10,
                    background: evaluation.diagnostics[0].severity === 'ok' ? 'rgba(16,185,129,0.1)' : 'rgba(234,179,8,0.12)',
                    border: `1px solid ${evaluation.diagnostics[0].severity === 'ok' ? 'rgba(16,185,129,0.35)' : 'rgba(234,179,8,0.4)'}`,
                    color: '#e2e8f0',
                  }}
                >
                  <div style={{ fontWeight: 700, fontSize: 10, color: evaluation.diagnostics[0].severity === 'ok' ? '#10b981' : '#facc15' }}>
                    CONFIG ADVISOR ({evaluation.diagnostics.length})
                  </div>
                  <div style={{ marginTop: 2 }}>{evaluation.diagnostics[0].title}</div>
                </div>
              )}

              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  onClick={() => setCurrentView('LINK_BUDGET')}
                  style={{
                    flex: 1,
                    background: 'rgba(255, 255, 255, 0.08)',
                    border: '1px solid rgba(255, 255, 255, 0.18)',
                    color: '#f8fafc',
                    padding: '8px 10px',
                    borderRadius: 6,
                    fontSize: 11,
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  Full Link Budget
                </button>
                <button
                  onClick={() => setCurrentView('CHANNELS')}
                  style={{
                    flex: 1,
                    background: 'rgba(56, 189, 248, 0.16)',
                    border: '1px solid #38bdf8',
                    color: '#38bdf8',
                    padding: '8px 10px',
                    borderRadius: 6,
                    fontSize: 11,
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  NR Sweeps →
                </button>
              </div>
            </div>
          )}

          {/* Bottom Dock Controls (Exact Orbitors Style) */}
          <div
            className="glass-panel"
            style={{
              position: 'absolute',
              bottom: 20,
              left: '50%',
              transform: 'translateX(-50%)',
              zIndex: 30,
              display: 'flex',
              alignItems: 'center',
              gap: 14,
              padding: '8px 18px',
            }}
          >
            <button
              onClick={() => setAutoRotate(!autoRotate)}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                background: autoRotate ? 'rgba(255, 255, 255, 0.12)' : 'rgba(255, 255, 255, 0.04)',
                border: autoRotate ? '1px solid rgba(255, 255, 255, 0.25)' : '1px solid rgba(255, 255, 255, 0.08)',
                color: autoRotate ? '#f8fafc' : '#94a3b8',
                padding: '6px 12px',
                borderRadius: 6,
                fontSize: 11,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              <RotateCw size={13} />
              {autoRotate ? 'Auto-Rotate ON' : 'Paused'}
            </button>

            <button
              onClick={() => setShowOrbits(!showOrbits)}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                background: showOrbits ? 'rgba(255, 255, 255, 0.12)' : 'rgba(255, 255, 255, 0.04)',
                border: showOrbits ? '1px solid rgba(255, 255, 255, 0.25)' : '1px solid rgba(255, 255, 255, 0.08)',
                color: showOrbits ? '#f8fafc' : '#94a3b8',
                padding: '6px 12px',
                borderRadius: 6,
                fontSize: 11,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              {showOrbits ? <Eye size={13} /> : <EyeOff size={13} />}
              {showOrbits ? 'Orbits Visible' : 'Orbits Hidden'}
            </button>

            <button
              onClick={() => setCameraMode(cameraMode === 'EARTH' ? 'SOLAR' : 'EARTH')}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                background: cameraMode === 'SOLAR' ? 'rgba(56, 189, 248, 0.2)' : 'rgba(255, 255, 255, 0.04)',
                border: cameraMode === 'SOLAR' ? '1px solid #38bdf8' : '1px solid rgba(255, 255, 255, 0.1)',
                color: cameraMode === 'SOLAR' ? '#38bdf8' : '#94a3b8',
                padding: '6px 12px',
                borderRadius: 6,
                fontSize: 11,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              <Orbit size={13} />
              {cameraMode === 'SOLAR' ? 'Focus Earth Fleet' : 'View Solar Planets'}
            </button>

            <span style={{ width: 1, height: 16, background: 'rgba(255, 255, 255, 0.1)' }} />

            <div style={{ fontSize: 11, color: '#64748b', display: 'flex', alignItems: 'center', gap: 6 }}>
              <Compass size={12} />
              Drag to rotate • Scroll to zoom LEO/MEO/GEO • Click satellite to inspect
            </div>
          </div>
        </div>
      )}

      {currentView === 'LINK_BUDGET' && (
        <LinkBudgetView
          evaluation={evaluation}
          scenario={scenario}
          setScenario={setScenario}
          presets={presets}
          constellation={constellation}
          selectedSatId={selectedSatId}
          onSelectSatellite={handleSelectSatellite}
          onExportJson={handleExportJson}
          onExportCsv={handleExportCsv}
        />
      )}

      {currentView === 'CHANNELS' && <ChannelsSweepsView evaluation={evaluation} sweeps={sweeps} />}

      {currentView === 'PASSES' && (
        <PassesTimingView evaluation={evaluation} passData={passData} scenario={scenario} setScenario={setScenario} presets={presets} />
      )}

      {currentView === 'VALIDATION' && (
        <ValidationView
          validationCases={validationCases}
          onExportGeoJson={handleExportGeoJson}
          onExportJson={handleExportJson}
        />
      )}
    </div>
  );
}
