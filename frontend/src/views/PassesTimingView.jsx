import React, { useEffect, useState } from 'react';
import { Clock, Waves, Compass, ArrowLeftRight, AlertTriangle, CheckCircle2, Info, ShieldAlert, Play, Pause, RotateCcw } from 'lucide-react';
import { api } from '../api';
import { LineChart } from '../components/SvgCharts';

const MODE_LABELS = {
  a3_measurement: 'A3 Measurement (SNR/RSRP)',
  elevation_cho: 'Elevation-Based CHO (Rel-17)',
  ephemeris_cho: 'Ephemeris/Time CHO (Rel-17)',
};

const inputStyle = {
  width: '100%',
  background: 'rgba(15, 23, 42, 0.9)',
  border: '1px solid rgba(255, 255, 255, 0.14)',
  borderRadius: 6,
  color: '#f8fafc',
  padding: '6px 8px',
  fontSize: 12,
};

const labelStyle = {
  fontSize: 11,
  color: '#94a3b8',
  display: 'block',
  marginBottom: 4,
};

export default function PassesTimingView({ evaluation, passData, scenario, setScenario, presets }) {
  const [hoConfig, setHoConfig] = useState({
    trigger_mode: 'a3_measurement',
    orbit_scope: 'SAME',
    horizon_min: 90,
    step_sec: 30,
    hysteresis_db: 2.0,
    ttt_sec: 30,
    elev_threshold_deg: 15.0,
    elev_margin_deg: 5.0,
    ephemeris_lead_sec: 60,
  });
  const [hoData, setHoData] = useState(null);
  const [hoLoading, setHoLoading] = useState(false);
  const [hoError, setHoError] = useState(null);
  const [simIdx, setSimIdx] = useState(0);
  const [simPlaying, setSimPlaying] = useState(false);
  const [simSpeed, setSimSpeed] = useState(4);

  useEffect(() => {
    if (!scenario) return;
    let cancelled = false;
    setHoLoading(true);
    setHoError(null);
    const timer = setTimeout(() => {
      api
        .handover({ ...scenario, ...hoConfig })
        .then((res) => {
          if (!cancelled) {
            setHoData(res);
            setSimIdx(0);
            setSimPlaying(false);
            setHoLoading(false);
          }
        })
        .catch((err) => {
          if (!cancelled) {
            setHoError(err.message || 'Handover simulation failed');
            setHoLoading(false);
          }
        });
    }, 100);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [scenario, hoConfig]);

  useEffect(() => {
    if (!simPlaying || !hoData?.timeline?.length) return;
    const intervalMs = Math.max(80, Math.round(600 / simSpeed));
    const timer = setInterval(() => {
      setSimIdx((prev) => {
        if (prev >= hoData.timeline.length - 1) {
          setSimPlaying(false);
          return prev;
        }
        return prev + 1;
      });
    }, intervalMs);
    return () => clearInterval(timer);
  }, [simPlaying, simSpeed, hoData]);

  if (!evaluation) return null;
  const td = evaluation.timing_and_doppler;
  const geom = evaluation.geometry;
  const points = passData?.points || [];

  const cards = [
    { label: 'One-Way Delay', value: `${td.one_way_delay_ms} ms`, sub: `Slant ${geom.slant_range_km} km`, color: '#38bdf8' },
    { label: 'Round-Trip Time (RTT)', value: `${td.rtt_ms} ms`, sub: `Payload: ${td.payload_type}`, color: '#a855f7' },
    { label: 'Timing Advance / K_offset', value: `${td.k_offset_slots} slots`, sub: `TA ${td.timing_advance_ms} ms @ ${td.scs_khz} kHz`, color: '#10b981' },
    { label: 'Max Doppler Shift', value: `±${td.max_doppler_khz} kHz`, sub: `Rate ${td.doppler_rate_hz_s} Hz/s`, color: '#f59e0b' },
  ];

  const hoSummary = hoData?.summary;
  const timeline = hoData?.timeline || [];
  const simFrame = timeline[Math.min(simIdx, Math.max(0, timeline.length - 1))] || null;
  const minElMask = Number(scenario?.min_elevation_deg ?? 10);
  const hoCountSoFar = simFrame
    ? (hoData?.events || []).filter((e) => e.type !== 'attach' && e.type !== 'outage' && e.t_sec <= simFrame.t_sec).length
    : 0;
  const recentHoEvent = simFrame
    ? (hoData?.events || []).find((e) => e.type !== 'attach' && Math.abs(e.t_sec - simFrame.t_sec) <= (hoData?.step_sec || 30))
    : null;

  const skySize = 260;
  const skyCenter = skySize / 2;
  const skyRadius = 104;
  const polarToXY = (elDeg, azDeg) => {
    const r = ((90 - Math.max(0, Math.min(90, elDeg))) / 90) * skyRadius;
    const rad = ((azDeg - 90) * Math.PI) / 180;
    return { x: skyCenter + r * Math.cos(rad), y: skyCenter + r * Math.sin(rad) };
  };

  return (
    <div style={{ padding: '86px 24px 28px', height: '100vh', overflowY: 'auto' }}>
      <div style={{ maxWidth: 1280, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 16 }}>
        {/* Timing & Doppler KPIs */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
          {cards.map((c) => (
            <div key={c.label} className="glass-panel" style={{ padding: 16 }}>
              <div style={{ fontSize: 11, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.05em' }}>{c.label}</div>
              <div className="mono" style={{ fontSize: 22, fontWeight: 700, color: c.color, marginTop: 6 }}>{c.value}</div>
              <div className="mono" style={{ fontSize: 11, color: '#64748b', marginTop: 4 }}>{c.sub}</div>
            </div>
          ))}
        </div>

        {/* Pass Summary */}
        {passData && (
          <div className="glass-panel" style={{ padding: 16, display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <Compass size={18} color="#38bdf8" />
              <span style={{ fontSize: 14, fontWeight: 600 }}>Overhead Pass Summary ({passData.name || scenario?.orbit_type})</span>
            </div>
            <div className="mono" style={{ fontSize: 12, color: '#cbd5e1', display: 'flex', gap: 20, flexWrap: 'wrap' }}>
              <span>Visibility Window: <strong>{Math.round(passData.pass_duration_sec / 60)} min</strong></span>
              <span>Peak Elevation: <strong>{passData.max_elevation_deg}°</strong></span>
              <span>Orbital Period: <strong>{geom.orbital_period_min} min</strong></span>
            </div>
          </div>
        )}

        {/* Pass Charts */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(460px, 1fr))', gap: 16 }}>
          <div className="glass-panel" style={{ padding: 18 }}>
            <h4 style={{ fontSize: 14, fontWeight: 600, marginBottom: 8, display: 'flex', alignItems: 'center', gap: 6 }}>
              <Clock size={14} color="#38bdf8" /> Elevation Angle Over Pass (t in sec)
            </h4>
            <LineChart
              data={points}
              xKey="t_sec"
              xLabel="Time from Start (s)"
              yUnit="deg"
              series={[{ key: 'elevation_deg', label: 'Elevation (deg)', color: '#38bdf8' }]}
            />
          </div>

          <div className="glass-panel" style={{ padding: 18 }}>
            <h4 style={{ fontSize: 14, fontWeight: 600, marginBottom: 8, display: 'flex', alignItems: 'center', gap: 6 }}>
              <Waves size={14} color="#f59e0b" /> Doppler Shift S-Curve Over Pass (kHz)
            </h4>
            <LineChart
              data={points}
              xKey="t_sec"
              xLabel="Time from Start (s)"
              yUnit="kHz"
              series={[{ key: 'doppler_khz', label: 'Doppler (kHz)', color: '#f59e0b' }]}
            />
          </div>
        </div>

        {/* MULTI-SATELLITE NTN HANDOVER SIMULATOR */}
        <div className="glass-panel" style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <ArrowLeftRight size={18} color="#10b981" />
              <h3 style={{ fontSize: 15, fontWeight: 700, margin: 0 }}>Multi-Satellite NTN Handover Simulator (3GPP Rel-17/18)</h3>
            </div>
            <div className="mono" style={{ fontSize: 11, color: '#94a3b8' }}>
              {hoLoading
                ? 'Propagating live SGP4 constellation...'
                : hoData
                ? `${hoData.source} • Pool: ${hoData.candidate_pool_size} ${hoData.orbit_scope} sats • Mask >= ${scenario?.min_elevation_deg ?? 10}°`
                : ''}
            </div>
          </div>

          {/* Live Network Planner RF Settings (Synced with Link Budget) */}
          {setScenario && scenario && (
            <div
              style={{
                background: 'rgba(15, 23, 42, 0.55)',
                border: '1px solid rgba(56, 189, 248, 0.18)',
                borderRadius: 10,
                padding: 12,
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
              }}
            >
              <div style={{ fontSize: 11, fontWeight: 700, color: '#38bdf8', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                Live Network Planner RF Settings (Synced in Real Time)
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 10 }}>
                <div>
                  <label style={labelStyle}>Dish Diameter (m)</label>
                  <input
                    type="number"
                    min={0.1}
                    max={25}
                    step={0.1}
                    style={inputStyle}
                    value={scenario.sat_dish_diameter_m ?? 1.4}
                    onChange={(e) => setScenario((p) => ({ ...p, sat_dish_diameter_m: Number(e.target.value) }))}
                  />
                </div>
                <div>
                  <label style={labelStyle}>Sat TX Power (W)</label>
                  <input
                    type="number"
                    min={1}
                    max={5000}
                    step={5}
                    style={inputStyle}
                    value={scenario.sat_tx_power_w ?? 50}
                    onChange={(e) => setScenario((p) => ({ ...p, sat_tx_power_w: Number(e.target.value) }))}
                  />
                </div>
                <div>
                  <label style={labelStyle}>DL Freq (GHz)</label>
                  <input
                    type="number"
                    min={0.4}
                    max={50}
                    step={0.1}
                    style={inputStyle}
                    value={scenario.dl_freq_ghz ?? scenario.freq_ghz ?? 2.0}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      setScenario((p) => ({ ...p, dl_freq_ghz: v, freq_ghz: v }));
                    }}
                  />
                </div>
                <div>
                  <label style={labelStyle}>Min Elevation (°)</label>
                  <input
                    type="number"
                    min={5}
                    max={45}
                    step={1}
                    style={inputStyle}
                    value={scenario.min_elevation_deg ?? 10}
                    onChange={(e) => setScenario((p) => ({ ...p, min_elevation_deg: Number(e.target.value) }))}
                  />
                </div>
                <div>
                  <label style={labelStyle}>UE Terminal</label>
                  <select
                    style={inputStyle}
                    value={scenario.ue_preset || 'handheld'}
                    onChange={(e) => setScenario((p) => ({ ...p, ue_preset: e.target.value }))}
                  >
                    {presets?.ue_presets
                      ? Object.entries(presets.ue_presets).map(([k, v]) => (
                          <option key={k} value={k}>
                            {v.name || v.label || k}
                          </option>
                        ))
                      : <option value="handheld">Handheld</option>}
                  </select>
                </div>
                <div>
                  <label style={labelStyle}>Environment</label>
                  <select
                    style={inputStyle}
                    value={scenario.env_preset || 'rural_los'}
                    onChange={(e) => setScenario((p) => ({ ...p, env_preset: e.target.value }))}
                  >
                    {presets?.environment_presets
                      ? Object.entries(presets.environment_presets).map(([k, v]) => (
                          <option key={k} value={k}>
                            {v.name || v.label || k}
                          </option>
                        ))
                      : <option value="rural_los">Rural LOS</option>}
                  </select>
                </div>
              </div>
            </div>
          )}

          {/* Policy Controls */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))', gap: 12 }}>
            <div>
              <label style={labelStyle}>Handover Trigger Policy</label>
              <select
                style={inputStyle}
                value={hoConfig.trigger_mode}
                onChange={(e) => setHoConfig((p) => ({ ...p, trigger_mode: e.target.value }))}
              >
                <option value="a3_measurement">A3 Measurement (SNR/RSRP)</option>
                <option value="elevation_cho">Elevation CHO (Rel-17)</option>
                <option value="ephemeris_cho">Ephemeris / Time CHO</option>
              </select>
            </div>

            <div>
              <label style={labelStyle}>Candidate Orbit Scope</label>
              <select
                style={inputStyle}
                value={hoConfig.orbit_scope}
                onChange={(e) => setHoConfig((p) => ({ ...p, orbit_scope: e.target.value }))}
              >
                <option value="SAME">Selected Orbit ({scenario?.orbit_type || 'LEO'})</option>
                <option value="LEO">LEO Only</option>
                <option value="MEO">MEO Only</option>
                <option value="GEO">GEO Only</option>
                <option value="ALL">All Orbits (LEO+MEO+GEO)</option>
              </select>
            </div>

            <div>
              <label style={labelStyle}>Simulation Window</label>
              <select
                style={inputStyle}
                value={hoConfig.horizon_min}
                onChange={(e) => setHoConfig((p) => ({ ...p, horizon_min: Number(e.target.value) }))}
              >
                <option value={60}>60 min</option>
                <option value={90}>90 min</option>
                <option value={120}>120 min</option>
                <option value={180}>180 min</option>
              </select>
            </div>

            {hoConfig.trigger_mode === 'a3_measurement' && (
              <>
                <div>
                  <label style={labelStyle}>A3 Hysteresis (dB)</label>
                  <input
                    type="number"
                    min={0}
                    max={10}
                    step={0.5}
                    style={inputStyle}
                    value={hoConfig.hysteresis_db}
                    onChange={(e) => setHoConfig((p) => ({ ...p, hysteresis_db: Number(e.target.value) }))}
                  />
                </div>
                <div>
                  <label style={labelStyle}>Time-to-Trigger (s)</label>
                  <input
                    type="number"
                    min={0}
                    max={180}
                    step={15}
                    style={inputStyle}
                    value={hoConfig.ttt_sec}
                    onChange={(e) => setHoConfig((p) => ({ ...p, ttt_sec: Number(e.target.value) }))}
                  />
                </div>
              </>
            )}

            {hoConfig.trigger_mode === 'elevation_cho' && (
              <>
                <div>
                  <label style={labelStyle}>Serving Threshold (°)</label>
                  <input
                    type="number"
                    min={5}
                    max={45}
                    step={1}
                    style={inputStyle}
                    value={hoConfig.elev_threshold_deg}
                    onChange={(e) => setHoConfig((p) => ({ ...p, elev_threshold_deg: Number(e.target.value) }))}
                  />
                </div>
                <div>
                  <label style={labelStyle}>Candidate Margin (°)</label>
                  <input
                    type="number"
                    min={0}
                    max={20}
                    step={1}
                    style={inputStyle}
                    value={hoConfig.elev_margin_deg}
                    onChange={(e) => setHoConfig((p) => ({ ...p, elev_margin_deg: Number(e.target.value) }))}
                  />
                </div>
              </>
            )}

            {hoConfig.trigger_mode === 'ephemeris_cho' && (
              <div>
                <label style={labelStyle}>Ephemeris Lead Time (s)</label>
                <input
                  type="number"
                  min={0}
                  max={300}
                  step={30}
                  style={inputStyle}
                  value={hoConfig.ephemeris_lead_sec}
                  onChange={(e) => setHoConfig((p) => ({ ...p, ephemeris_lead_sec: Number(e.target.value) }))}
                />
              </div>
            )}
          </div>

          {hoError && (
            <div style={{ padding: 10, borderRadius: 8, background: 'rgba(239, 68, 68, 0.14)', border: '1px solid rgba(239, 68, 68, 0.35)', color: '#fca5a5', fontSize: 12 }}>
              {hoError}
            </div>
          )}

          {hoSummary && (
            <>
              {/* Live Interactive Handover Simulation Player + Polar Skyplot */}
              {simFrame && (
                <div
                  style={{
                    background: 'rgba(8, 14, 28, 0.78)',
                    border: recentHoEvent ? '1px solid rgba(16, 185, 129, 0.65)' : '1px solid rgba(56, 189, 248, 0.22)',
                    borderRadius: 12,
                    padding: 16,
                    display: 'grid',
                    gridTemplateColumns: 'minmax(260px, 280px) 1fr',
                    gap: 18,
                    alignItems: 'center',
                  }}
                >
                  {/* Polar Skyplot */}
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
                    <svg width={skySize} height={skySize} viewBox={`0 0 ${skySize} ${skySize}`} style={{ background: 'rgba(3, 7, 18, 0.75)', borderRadius: '50%', border: '1px solid rgba(255,255,255,0.08)' }}>
                      {[0, 30, 60].map((el) => (
                        <circle
                          key={el}
                          cx={skyCenter}
                          cy={skyCenter}
                          r={((90 - el) / 90) * skyRadius}
                          fill="none"
                          stroke="rgba(148, 163, 184, 0.16)"
                          strokeWidth="1"
                        />
                      ))}
                      {/* Min elevation mask ring */}
                      <circle
                        cx={skyCenter}
                        cy={skyCenter}
                        r={((90 - minElMask) / 90) * skyRadius}
                        fill="none"
                        stroke="rgba(245, 158, 11, 0.45)"
                        strokeWidth="1.2"
                        strokeDasharray="4 4"
                      />
                      <line x1={skyCenter} y1={skyCenter - skyRadius} x2={skyCenter} y2={skyCenter + skyRadius} stroke="rgba(148,163,184,0.14)" />
                      <line x1={skyCenter - skyRadius} y1={skyCenter} x2={skyCenter + skyRadius} y2={skyCenter} stroke="rgba(148,163,184,0.14)" />
                      <text x={skyCenter} y={14} textAnchor="middle" fill="#94a3b8" fontSize="10" fontWeight="700">N</text>
                      <text x={skySize - 10} y={skyCenter + 3} textAnchor="middle" fill="#94a3b8" fontSize="10" fontWeight="700">E</text>
                      <text x={skyCenter} y={skySize - 6} textAnchor="middle" fill="#94a3b8" fontSize="10" fontWeight="700">S</text>
                      <text x={10} y={skyCenter + 3} textAnchor="middle" fill="#94a3b8" fontSize="10" fontWeight="700">W</text>

                      {/* UE Zenith Marker */}
                      <circle cx={skyCenter} cy={skyCenter} r="4" fill="#f8fafc" />

                      {/* Satellites in Sky & Active Serving Beam */}
                      {(simFrame.sats_in_sky || []).map((sat) => {
                        const pos = polarToXY(sat.el, sat.az);
                        const isServing = sat.serving;
                        const isCand = !isServing && sat.name === simFrame.best_cand_name;
                        const dotColor = isServing ? '#38bdf8' : isCand ? '#10b981' : sat.visible ? '#94a3b8' : '#475569';
                        return (
                          <g key={sat.norad_id}>
                            {isServing && (
                              <line
                                x1={skyCenter}
                                y1={skyCenter}
                                x2={pos.x}
                                y2={pos.y}
                                stroke="#38bdf8"
                                strokeWidth="2.4"
                                strokeOpacity="0.85"
                              />
                            )}
                            {isCand && (
                              <line
                                x1={skyCenter}
                                y1={skyCenter}
                                x2={pos.x}
                                y2={pos.y}
                                stroke="#10b981"
                                strokeWidth="1.2"
                                strokeDasharray="3 3"
                                strokeOpacity="0.65"
                              />
                            )}
                            <circle
                              cx={pos.x}
                              cy={pos.y}
                              r={isServing ? 6.5 : isCand ? 5 : 3.5}
                              fill={dotColor}
                              stroke="#030712"
                              strokeWidth="1.2"
                            />
                            {(isServing || isCand) && (
                              <text
                                x={pos.x + 8}
                                y={pos.y + 3}
                                fill={dotColor}
                                fontSize="9.5"
                                fontFamily="JetBrains Mono, monospace"
                                fontWeight="700"
                              >
                                {sat.name.slice(0, 12)}
                              </text>
                            )}
                          </g>
                        );
                      })}
                    </svg>
                    <div className="mono" style={{ fontSize: 10, color: '#94a3b8' }}>
                      Blue = Serving • Green = Best Candidate • Dashed = {minElMask}° Mask
                    </div>
                  </div>

                  {/* Playback Controls & Live Frame Telemetry */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <button
                          onClick={() => {
                            if (simIdx >= timeline.length - 1) setSimIdx(0);
                            setSimPlaying((p) => !p);
                          }}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 6,
                            background: simPlaying ? 'rgba(245, 158, 11, 0.2)' : 'rgba(16, 185, 129, 0.2)',
                            border: simPlaying ? '1px solid #f59e0b' : '1px solid #10b981',
                            color: simPlaying ? '#fbbf24' : '#34d399',
                            padding: '7px 14px',
                            borderRadius: 8,
                            fontSize: 12,
                            fontWeight: 700,
                            cursor: 'pointer',
                          }}
                        >
                          {simPlaying ? <Pause size={14} /> : <Play size={14} />}
                          {simPlaying ? 'Pause Simulation' : simIdx >= timeline.length - 1 ? 'Replay Simulation' : 'Play Handover Simulation'}
                        </button>
                        <button
                          onClick={() => {
                            setSimPlaying(false);
                            setSimIdx(0);
                          }}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 5,
                            background: 'rgba(255,255,255,0.06)',
                            border: '1px solid rgba(255,255,255,0.14)',
                            color: '#cbd5e1',
                            padding: '7px 10px',
                            borderRadius: 8,
                            fontSize: 12,
                            cursor: 'pointer',
                          }}
                        >
                          <RotateCcw size={13} /> Reset
                        </button>
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <span style={{ fontSize: 11, color: '#94a3b8' }}>Speed:</span>
                        {[1, 2, 4, 8].map((spd) => (
                          <button
                            key={spd}
                            onClick={() => setSimSpeed(spd)}
                            className="mono"
                            style={{
                              padding: '4px 8px',
                              borderRadius: 6,
                              fontSize: 11,
                              cursor: 'pointer',
                              background: simSpeed === spd ? 'rgba(56, 189, 248, 0.2)' : 'rgba(255,255,255,0.04)',
                              border: simSpeed === spd ? '1px solid #38bdf8' : '1px solid rgba(255,255,255,0.1)',
                              color: simSpeed === spd ? '#38bdf8' : '#94a3b8',
                            }}
                          >
                            {spd}x
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Time Scrubber */}
                    <div>
                      <div className="mono" style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: '#94a3b8', marginBottom: 4 }}>
                        <span>t = {simFrame.t_min} min ({simFrame.utc} UTC)</span>
                        <span>Step {simIdx + 1} / {timeline.length} • Horizon {hoData.horizon_min} min</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={Math.max(0, timeline.length - 1)}
                        value={simIdx}
                        onChange={(e) => {
                          setSimPlaying(false);
                          setSimIdx(Number(e.target.value));
                        }}
                        style={{ width: '100%', accentColor: '#38bdf8', cursor: 'pointer' }}
                      />
                    </div>

                    {/* Live Telemetry Grid */}
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(145px, 1fr))', gap: 10 }}>
                      <div style={{ background: 'rgba(15, 23, 42, 0.7)', padding: 10, borderRadius: 8 }}>
                        <div style={{ fontSize: 10, color: '#94a3b8' }}>SERVING SATELLITE</div>
                        <div className="mono" style={{ fontSize: 13, fontWeight: 700, color: simFrame.serving_name === 'NONE' ? '#ef4444' : '#38bdf8', marginTop: 3 }}>
                          {simFrame.serving_name}
                        </div>
                        <div className="mono" style={{ fontSize: 11, color: '#cbd5e1' }}>
                          El {simFrame.serving_el_deg}° • SNR {simFrame.serving_snr_db} dB
                        </div>
                      </div>
                      <div style={{ background: 'rgba(15, 23, 42, 0.7)', padding: 10, borderRadius: 8 }}>
                        <div style={{ fontSize: 10, color: '#94a3b8' }}>BEST CANDIDATE</div>
                        <div className="mono" style={{ fontSize: 13, fontWeight: 700, color: '#10b981', marginTop: 3 }}>
                          {simFrame.best_cand_name}
                        </div>
                        <div className="mono" style={{ fontSize: 11, color: '#cbd5e1' }}>
                          El {simFrame.best_cand_el_deg}° • In view: {simFrame.visible_count}
                        </div>
                      </div>
                      <div style={{ background: 'rgba(15, 23, 42, 0.7)', padding: 10, borderRadius: 8 }}>
                        <div style={{ fontSize: 10, color: '#94a3b8' }}>HANDOVERS SO FAR</div>
                        <div className="mono" style={{ fontSize: 16, fontWeight: 700, color: '#f8fafc', marginTop: 3 }}>
                          {hoCountSoFar}
                        </div>
                        <div className="mono" style={{ fontSize: 11, color: '#94a3b8' }}>
                          Policy: {MODE_LABELS[hoData.active_mode]}
                        </div>
                      </div>
                    </div>

                    {/* Live Handover Flash Banner */}
                    {recentHoEvent && (
                      <div
                        className="mono"
                        style={{
                          padding: '9px 12px',
                          borderRadius: 8,
                          background: recentHoEvent.type === 'outage' ? 'rgba(239, 68, 68, 0.18)' : 'rgba(16, 185, 129, 0.18)',
                          border: recentHoEvent.type === 'outage' ? '1px solid #ef4444' : '1px solid #10b981',
                          fontSize: 12,
                          color: '#f8fafc',
                        }}
                      >
                        <strong>[{recentHoEvent.utc} UTC] {recentHoEvent.type.toUpperCase()}:</strong>{' '}
                        {recentHoEvent.from_sat} → {recentHoEvent.to_sat} ({recentHoEvent.interruption_ms} ms break) — {recentHoEvent.reason}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Handover KPIs */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 10 }}>
                <div style={{ background: 'rgba(15, 23, 42, 0.65)', padding: 12, borderRadius: 8, border: '1px solid rgba(255,255,255,0.06)' }}>
                  <div style={{ fontSize: 11, color: '#94a3b8' }}>TOTAL HANDOVERS</div>
                  <div className="mono" style={{ fontSize: 20, fontWeight: 700, color: '#38bdf8', marginTop: 4 }}>{hoSummary.total_handovers}</div>
                  <div className="mono" style={{ fontSize: 11, color: '#64748b' }}>{hoSummary.handover_rate_per_hr} HOs/hr</div>
                </div>
                <div style={{ background: 'rgba(15, 23, 42, 0.65)', padding: 12, borderRadius: 8, border: '1px solid rgba(255,255,255,0.06)' }}>
                  <div style={{ fontSize: 11, color: '#94a3b8' }}>AVG DWELL TIME</div>
                  <div className="mono" style={{ fontSize: 20, fontWeight: 700, color: '#10b981', marginTop: 4 }}>{Math.round(hoSummary.avg_dwell_sec / 60)} min</div>
                  <div className="mono" style={{ fontSize: 11, color: '#64748b' }}>{hoSummary.avg_dwell_sec} s per sat</div>
                </div>
                <div style={{ background: 'rgba(15, 23, 42, 0.65)', padding: 12, borderRadius: 8, border: '1px solid rgba(255,255,255,0.06)' }}>
                  <div style={{ fontSize: 11, color: '#94a3b8' }}>PING-PONG EVENTS</div>
                  <div className="mono" style={{ fontSize: 20, fontWeight: 700, color: hoSummary.ping_pong_count > 0 ? '#ef4444' : '#10b981', marginTop: 4 }}>{hoSummary.ping_pong_count}</div>
                  <div className="mono" style={{ fontSize: 11, color: '#64748b' }}>Re-attach within 90s</div>
                </div>
                <div style={{ background: 'rgba(15, 23, 42, 0.65)', padding: 12, borderRadius: 8, border: '1px solid rgba(255,255,255,0.06)' }}>
                  <div style={{ fontSize: 11, color: '#94a3b8' }}>AVAILABILITY & OUTAGE</div>
                  <div className="mono" style={{ fontSize: 20, fontWeight: 700, color: hoSummary.availability_pct >= 99 ? '#10b981' : '#f59e0b', marginTop: 4 }}>{hoSummary.availability_pct}%</div>
                  <div className="mono" style={{ fontSize: 11, color: '#64748b' }}>HO break: {hoSummary.total_interruption_ms} ms • Gap: {Math.round(hoSummary.coverage_gap_sec / 60)} min</div>
                </div>
              </div>

              {/* Handover Advisor */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {hoData.advisor.map((item, idx) => {
                  const tone = item.severity === 'error' ? '#ef4444' : item.severity === 'warning' ? '#f59e0b' : '#10b981';
                  const Icon = item.severity === 'error' ? ShieldAlert : item.severity === 'warning' ? AlertTriangle : CheckCircle2;
                  return (
                    <div
                      key={idx}
                      style={{
                        display: 'flex',
                        alignItems: 'flex-start',
                        gap: 10,
                        padding: '10px 12px',
                        borderRadius: 8,
                        background: `${tone}15`,
                        border: `1px solid ${tone}44`,
                        fontSize: 12,
                      }}
                    >
                      <Icon size={16} color={tone} style={{ flexShrink: 0, marginTop: 2 }} />
                      <div>
                        <div style={{ fontWeight: 600, color: '#f8fafc' }}>{item.issue}</div>
                        <div style={{ color: '#94a3b8', marginTop: 2 }}>{item.cause}</div>
                        <div style={{ color: '#cbd5e1', marginTop: 3 }}>
                          <strong>Fix:</strong> {item.fix}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Serving vs Best Candidate Elevation Chart & Mode Comparison */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(460px, 1fr))', gap: 16 }}>
                <div style={{ background: 'rgba(15, 23, 42, 0.55)', padding: 14, borderRadius: 10, border: '1px solid rgba(255,255,255,0.06)' }}>
                  <h4 style={{ fontSize: 13, fontWeight: 600, marginBottom: 8, display: 'flex', alignItems: 'center', gap: 6 }}>
                    <Info size={14} color="#38bdf8" /> Serving (Blue) vs Best Candidate (Green) Elevation (°)
                  </h4>
                  <LineChart
                    data={hoData.timeline.filter((_, idx) => idx % 2 === 0)}
                    xKey="t_min"
                    xLabel="Elapsed Time (min)"
                    yUnit="deg"
                    series={[
                      { key: 'serving_el_deg', label: 'Serving Elevation', color: '#38bdf8' },
                      { key: 'best_cand_el_deg', label: 'Best Candidate Elevation', color: '#10b981' },
                    ]}
                  />
                </div>

                <div style={{ background: 'rgba(15, 23, 42, 0.55)', padding: 14, borderRadius: 10, border: '1px solid rgba(255,255,255,0.06)', overflowX: 'auto' }}>
                  <h4 style={{ fontSize: 13, fontWeight: 600, marginBottom: 10 }}>3GPP Trigger Policy Comparison (Same SGP4 Window)</h4>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                    <thead>
                      <tr style={{ borderBottom: '1px solid rgba(255,255,255,0.1)', color: '#94a3b8', textAlign: 'left' }}>
                        <th style={{ padding: '6px 8px' }}>Policy</th>
                        <th style={{ padding: '6px 8px' }}>HOs</th>
                        <th style={{ padding: '6px 8px' }}>Dwell</th>
                        <th style={{ padding: '6px 8px' }}>Ping-Pong</th>
                        <th style={{ padding: '6px 8px' }}>Break (ms)</th>
                        <th style={{ padding: '6px 8px' }}>Avail.</th>
                      </tr>
                    </thead>
                    <tbody className="mono">
                      {hoData.comparison.map((row) => {
                        const active = row.mode === hoData.active_mode;
                        return (
                          <tr
                            key={row.mode}
                            style={{
                              borderBottom: '1px solid rgba(255,255,255,0.05)',
                              background: active ? 'rgba(56, 189, 248, 0.1)' : 'transparent',
                            }}
                          >
                            <td style={{ padding: '7px 8px', fontFamily: 'inherit', fontWeight: active ? 700 : 500, color: active ? '#38bdf8' : '#e2e8f0' }}>
                              {MODE_LABELS[row.mode] || row.mode}
                            </td>
                            <td style={{ padding: '7px 8px' }}>{row.total_handovers}</td>
                            <td style={{ padding: '7px 8px' }}>{Math.round(row.avg_dwell_sec / 60)}m</td>
                            <td style={{ padding: '7px 8px', color: row.ping_pong_count > 0 ? '#ef4444' : '#10b981' }}>{row.ping_pong_count}</td>
                            <td style={{ padding: '7px 8px' }}>{row.total_interruption_ms}</td>
                            <td style={{ padding: '7px 8px' }}>{row.availability_pct}%</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Chronological Handover Event Log */}
              <div style={{ background: 'rgba(15, 23, 42, 0.55)', padding: 14, borderRadius: 10, border: '1px solid rgba(255,255,255,0.06)', overflowX: 'auto' }}>
                <h4 style={{ fontSize: 13, fontWeight: 600, marginBottom: 10 }}>Handover & Attach Event Log ({hoData.events.length} events)</h4>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                  <thead>
                    <tr style={{ borderBottom: '1px solid rgba(255,255,255,0.1)', color: '#94a3b8', textAlign: 'left' }}>
                      <th style={{ padding: '6px 8px' }}>UTC</th>
                      <th style={{ padding: '6px 8px' }}>Type</th>
                      <th style={{ padding: '6px 8px' }}>Transition</th>
                      <th style={{ padding: '6px 8px' }}>Elevation</th>
                      <th style={{ padding: '6px 8px' }}>SNR Δ</th>
                      <th style={{ padding: '6px 8px' }}>Break</th>
                      <th style={{ padding: '6px 8px' }}>Reason</th>
                    </tr>
                  </thead>
                  <tbody className="mono">
                    {hoData.events.map((ev, i) => (
                      <tr key={i} style={{ borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
                        <td style={{ padding: '6px 8px', color: '#94a3b8' }}>{ev.utc}</td>
                        <td style={{ padding: '6px 8px', textTransform: 'uppercase', color: ev.type === 'outage' ? '#ef4444' : ev.type === 'cho' ? '#10b981' : '#38bdf8' }}>{ev.type}</td>
                        <td style={{ padding: '6px 8px', color: '#f8fafc' }}>{ev.from_sat} → {ev.to_sat}</td>
                        <td style={{ padding: '6px 8px' }}>{ev.from_el_deg}° → {ev.to_el_deg}°</td>
                        <td style={{ padding: '6px 8px', color: ev.snr_delta_db >= 0 ? '#10b981' : '#f59e0b' }}>{ev.snr_delta_db >= 0 ? `+${ev.snr_delta_db}` : ev.snr_delta_db} dB</td>
                        <td style={{ padding: '6px 8px' }}>{ev.interruption_ms} ms</td>
                        <td style={{ padding: '6px 8px', fontFamily: 'inherit', color: '#cbd5e1' }}>{ev.reason}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
