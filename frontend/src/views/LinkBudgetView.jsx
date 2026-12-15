import React from 'react';
import { CheckCircle2, AlertTriangle, Download, ArrowDownUp, Wrench, Info, Sliders } from 'lucide-react';

const SEVERITY_STYLE = {
  error: { color: '#f87171', bg: 'rgba(239, 68, 68, 0.12)', border: 'rgba(239, 68, 68, 0.4)' },
  warning: { color: '#facc15', bg: 'rgba(234, 179, 8, 0.12)', border: 'rgba(234, 179, 8, 0.4)' },
  info: { color: '#38bdf8', bg: 'rgba(56, 189, 248, 0.12)', border: 'rgba(56, 189, 248, 0.35)' },
  ok: { color: '#34d399', bg: 'rgba(16, 185, 129, 0.12)', border: 'rgba(16, 185, 129, 0.35)' },
};

export default function LinkBudgetView({
  evaluation,
  scenario,
  setScenario,
  presets,
  constellation = [],
  selectedSatId,
  onSelectSatellite,
  onExportJson,
  onExportCsv,
}) {
  if (!evaluation) return null;

  const { hardware, geometry, losses, downlink, uplink, verdict, timing_and_doppler, diagnostics = [] } = evaluation;
  const isPass = verdict.overall === 'PASS';

  const dlRows = [
    ['Downlink Frequency', `${downlink.freq_ghz} GHz`],
    ['Satellite EIRP', `${downlink.eirp_dbw} dBW`],
    ['Free-Space Path Loss (FSPL)', `-${losses.fspl_db} dB`],
    ['Atmospheric Gas (ITU-R P.676)', `-${losses.gaseous_loss_db} dB`],
    ['Rain Attenuation (ITU-R P.618)', `-${losses.rain_loss_db} dB`],
    ['Scintillation + Clutter + Shadow', `-${(losses.scintillation_db + losses.clutter_loss_db + losses.shadow_margin_db).toFixed(2)} dB`],
    ['Polarization & Pointing Loss', `-${losses.pol_and_pointing_db} dB`],
    ['UE G/T', `${downlink.ue_gt_db_k} dB/K`],
    ['Received Power (C)', `${downlink.rx_power_dbw} dBW`],
    ['C/N0', `${downlink.cn0_dbhz} dB-Hz`],
    ['Achieved SNR / SINR', `${downlink.snr_db} dB / ${downlink.sinr_db} dB`],
    ['Required SINR (Target)', `${downlink.required_sinr_db} dB`],
    ['Link Margin', `${downlink.margin_db} dB`],
    ['MAPL', `${downlink.mapl_db} dB`],
    ['MCS / Modulation', `MCS ${downlink.mcs_index} (${downlink.modulation})`],
    ['Est. Throughput', `${downlink.throughput_mbps} Mbps`],
  ];

  const ulRows = [
    ['Uplink Frequency', `${uplink.freq_ghz} GHz`],
    ['UE EIRP', `${uplink.ue_eirp_dbw} dBW`],
    ['UL FSPL', `-${losses.ul_fspl_db} dB`],
    ['UL Gas + Rain (ITU-R)', `-${(losses.ul_gaseous_loss_db + losses.ul_rain_loss_db).toFixed(2)} dB`],
    ['Total UL Propagation Loss', `-${losses.ul_total_prop_loss_db} dB`],
    ['Satellite G/T', `${uplink.sat_gt_db_k} dB/K`],
    ['Active Uplink Bandwidth', `${uplink.ul_bw_mhz} MHz`],
    ['Received Power (C)', `${uplink.rx_power_dbw} dBW`],
    ['C/N0', `${uplink.cn0_dbhz} dB-Hz`],
    ['Achieved SNR / SINR', `${uplink.snr_db} dB / ${uplink.sinr_db} dB`],
    ['Required SINR (Target)', `${uplink.required_sinr_db} dB`],
    ['Link Margin', `${uplink.margin_db} dB`],
    ['MAPL', `${uplink.mapl_db} dB`],
    ['MCS / Modulation', `MCS ${uplink.mcs_index} (${uplink.modulation})`],
    ['Est. Throughput', `${uplink.throughput_mbps} Mbps`],
  ];

  return (
    <div style={{ padding: '86px 24px 28px', height: '100vh', overflowY: 'auto' }}>
      <div style={{ maxWidth: 1280, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 16 }}>
        {/* Interactive RF & Hardware Configuration (Live Link Budget Controls) */}
        <div className="glass-panel" style={{ padding: 16 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <h3 style={{ fontSize: 14, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 8 }}>
              <Sliders size={15} color="#38bdf8" /> RF & Hardware Configuration
            </h3>
            <span className="mono" style={{ fontSize: 10, color: '#94a3b8' }}>
              Changes update Link Budget, Dish Gain & Config Advisor live
            </span>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))', gap: 10 }}>
            {constellation.length > 0 && (
              <div>
                <div style={{ fontSize: 10, color: '#94a3b8', marginBottom: 3 }}>Satellite (Live CelesTrak)</div>
                <select
                  className="ntn-select"
                  value={selectedSatId || ''}
                  onChange={(e) => {
                    const sat = constellation.find((s) => s.id === e.target.value);
                    if (sat && onSelectSatellite) onSelectSatellite(sat);
                  }}
                >
                  {constellation.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.orbit_type} · {s.name} ({s.altitude_km} km)
                    </option>
                  ))}
                </select>
              </div>
            )}

            {presets && (
              <>
                <div>
                  <div style={{ fontSize: 10, color: '#94a3b8', marginBottom: 3 }}>UE Terminal</div>
                  <select
                    className="ntn-select"
                    value={scenario.ue_preset}
                    onChange={(e) => setScenario((p) => ({ ...p, ue_preset: e.target.value }))}
                  >
                    {Object.values(presets.ue_presets).map((u) => (
                      <option key={u.id} value={u.id}>{u.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <div style={{ fontSize: 10, color: '#94a3b8', marginBottom: 3 }}>Environment</div>
                  <select
                    className="ntn-select"
                    value={scenario.env_preset}
                    onChange={(e) => setScenario((p) => ({ ...p, env_preset: e.target.value }))}
                  >
                    {Object.values(presets.environment_presets).map((env) => (
                      <option key={env.id} value={env.id}>{env.name}</option>
                    ))}
                  </select>
                </div>
              </>
            )}

            <div>
              <div style={{ fontSize: 10, color: '#94a3b8', marginBottom: 3 }}>Sat Dish Size (m)</div>
              <input
                className="ntn-input"
                type="number"
                step="0.1"
                min="0.2"
                max="20"
                value={scenario.sat_dish_diameter_m}
                onChange={(e) => setScenario((p) => ({ ...p, sat_dish_diameter_m: Number(e.target.value) || 0.5 }))}
              />
            </div>

            <div>
              <div style={{ fontSize: 10, color: '#94a3b8', marginBottom: 3 }}>HPA Power (W)</div>
              <input
                className="ntn-input"
                type="number"
                step="5"
                min="1"
                max="5000"
                value={scenario.sat_tx_power_w}
                onChange={(e) => setScenario((p) => ({ ...p, sat_tx_power_w: Number(e.target.value) || 10 }))}
              />
            </div>

            <div>
              <div style={{ fontSize: 10, color: '#94a3b8', marginBottom: 3 }}>Downlink Freq (GHz)</div>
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
              <div style={{ fontSize: 10, color: '#94a3b8', marginBottom: 3 }}>Uplink Freq (GHz)</div>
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

            <div>
              <div style={{ fontSize: 10, color: '#94a3b8', marginBottom: 3 }}>Transponder Width (MHz)</div>
              <input
                className="ntn-input"
                type="number"
                step="5"
                min="1"
                max="500"
                value={scenario.bandwidth_mhz}
                onChange={(e) => setScenario((p) => ({ ...p, bandwidth_mhz: Number(e.target.value) || 10 }))}
              />
            </div>

            <div>
              <div style={{ fontSize: 10, color: '#94a3b8', marginBottom: 3 }}>Elevation Angle (°)</div>
              <input
                className="ntn-input"
                type="number"
                step="1"
                min="5"
                max="90"
                value={scenario.elevation_deg}
                onChange={(e) => setScenario((p) => ({ ...p, elevation_deg: Number(e.target.value) || 30 }))}
              />
            </div>

            <div>
              <div style={{ fontSize: 10, color: '#94a3b8', marginBottom: 3 }}>SCS (kHz)</div>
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
              <div style={{ fontSize: 10, color: '#94a3b8', marginBottom: 3 }}>Payload Type</div>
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

        {/* Top Verdict Banner */}
        <div
          className="glass-panel"
          style={{
            padding: '16px 20px',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 12,
            borderColor: isPass ? 'rgba(16, 185, 129, 0.35)' : 'rgba(239, 68, 68, 0.4)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
            {isPass ? <CheckCircle2 size={28} color="#10b981" /> : <AlertTriangle size={28} color="#ef4444" />}
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span style={{ fontSize: 18, fontWeight: 700 }}>
                  Link Verdict: <span style={{ color: isPass ? '#10b981' : '#ef4444' }}>{verdict.overall}</span>
                </span>
                <span
                  className="mono"
                  style={{
                    fontSize: 11,
                    padding: '2px 8px',
                    borderRadius: 999,
                    background: 'rgba(56, 189, 248, 0.14)',
                    color: '#38bdf8',
                    border: '1px solid rgba(56, 189, 248, 0.3)',
                  }}
                >
                  Weaker Link: {verdict.weaker_link} ({verdict.min_margin_db} dB)
                </span>
              </div>
              <div className="mono" style={{ fontSize: 12, color: '#94a3b8', marginTop: 4 }}>
                {scenario.orbit_type} · {scenario.altitude_km} km · El {scenario.elevation_deg}° · DL {downlink.freq_ghz} GHz / UL {uplink.freq_ghz} GHz ·{' '}
                BW {scenario.bandwidth_mhz} MHz · Slant {geometry.slant_range_km} km · Delay {timing_and_doppler.one_way_delay_ms} ms
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', gap: 8 }}>
            <button
              onClick={onExportCsv}
              className="glass-panel-interactive mono"
              style={{ padding: '8px 12px', fontSize: 11, color: '#e2e8f0', display: 'flex', alignItems: 'center', gap: 6 }}
            >
              <Download size={13} /> Export CSV
            </button>
            <button
              onClick={onExportJson}
              className="glass-panel-interactive mono"
              style={{ padding: '8px 12px', fontSize: 11, color: '#38bdf8', display: 'flex', alignItems: 'center', gap: 6 }}
            >
              <Download size={13} /> Export JSON
            </button>
          </div>
        </div>

        {/* Derived Dish & Hardware Readout */}
        {hardware?.dish_diameter_m && (
          <div className="glass-panel" style={{ padding: '12px 18px', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 12 }}>
            <div>
              <div style={{ fontSize: 10, color: '#94a3b8' }}>Dish Diameter</div>
              <div className="mono" style={{ fontSize: 15, fontWeight: 700, color: '#f8fafc' }}>{hardware.dish_diameter_m} m</div>
            </div>
            <div>
              <div style={{ fontSize: 10, color: '#94a3b8' }}>Sat Gain (DL / UL)</div>
              <div className="mono" style={{ fontSize: 15, fontWeight: 700, color: '#38bdf8' }}>{hardware.sat_gain_dl_dbi} / {hardware.sat_gain_ul_dbi} dBi</div>
            </div>
            <div>
              <div style={{ fontSize: 10, color: '#94a3b8' }}>3 dB Beamwidth</div>
              <div className="mono" style={{ fontSize: 15, fontWeight: 700, color: '#f59e0b' }}>{hardware.beamwidth_dl_deg}°</div>
            </div>
            <div>
              <div style={{ fontSize: 10, color: '#94a3b8' }}>Spot Footprint</div>
              <div className="mono" style={{ fontSize: 15, fontWeight: 700, color: '#a855f7' }}>{geometry.beam_diameter_km} km</div>
            </div>
            <div>
              <div style={{ fontSize: 10, color: '#94a3b8' }}>Sat EIRP / G/T</div>
              <div className="mono" style={{ fontSize: 15, fontWeight: 700, color: '#10b981' }}>{hardware.eirp_dbw} dBW / {hardware.sat_gt_db_k} dB/K</div>
            </div>
          </div>
        )}

        {/* Config Advisor: Potential Problems & How to Fix Them */}
        {diagnostics.length > 0 && (
          <div className="glass-panel" style={{ padding: 18 }}>
            <h3 style={{ fontSize: 15, fontWeight: 700, marginBottom: 12, display: 'flex', alignItems: 'center', gap: 8 }}>
              <Wrench size={16} color="#38bdf8" /> Config Advisor — Potential Problems & Fixes
            </h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {diagnostics.map((item) => {
                const st = SEVERITY_STYLE[item.severity] || SEVERITY_STYLE.info;
                return (
                  <div
                    key={item.code}
                    style={{
                      padding: '10px 14px',
                      borderRadius: 8,
                      background: st.bg,
                      border: `1px solid ${st.border}`,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700, fontSize: 13, color: st.color }}>
                      {item.severity === 'ok' ? <CheckCircle2 size={14} /> : item.severity === 'info' ? <Info size={14} /> : <AlertTriangle size={14} />}
                      <span>{item.title}</span>
                    </div>
                    <div style={{ fontSize: 12, color: '#cbd5e1', marginTop: 4 }}>{item.problem}</div>
                    <div style={{ fontSize: 12, color: '#f8fafc', marginTop: 4 }}>
                      <strong style={{ color: st.color }}>Fix:</strong> {item.fix}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* DL & UL Comparison Tables */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(420px, 1fr))', gap: 16 }}>
          <div className="glass-panel" style={{ padding: 18 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <h3 style={{ fontSize: 15, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 8 }}>
                <ArrowDownUp size={15} color="#38bdf8" /> Downlink (Satellite → UE)
              </h3>
              <span
                className="mono"
                style={{
                  fontSize: 11,
                  fontWeight: 700,
                  padding: '2px 8px',
                  borderRadius: 6,
                  color: downlink.status === 'PASS' ? '#10b981' : '#ef4444',
                  background: downlink.status === 'PASS' ? 'rgba(16,185,129,0.14)' : 'rgba(239,68,68,0.14)',
                }}
              >
                {downlink.status} · {downlink.margin_db} dB
              </span>
            </div>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
              <tbody>
                {dlRows.map(([k, v]) => (
                  <tr key={k} style={{ borderBottom: '1px solid rgba(255,255,255,0.06)' }}>
                    <td style={{ padding: '7px 4px', color: '#94a3b8' }}>{k}</td>
                    <td className="mono" style={{ padding: '7px 4px', textAlign: 'right', color: '#f8fafc', fontWeight: 500 }}>
                      {v}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="glass-panel" style={{ padding: 18 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <h3 style={{ fontSize: 15, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 8 }}>
                <ArrowDownUp size={15} color="#f59e0b" /> Uplink (UE → Satellite)
              </h3>
              <span
                className="mono"
                style={{
                  fontSize: 11,
                  fontWeight: 700,
                  padding: '2px 8px',
                  borderRadius: 6,
                  color: uplink.status === 'PASS' ? '#10b981' : '#ef4444',
                  background: uplink.status === 'PASS' ? 'rgba(16,185,129,0.14)' : 'rgba(239,68,68,0.14)',
                }}
              >
                {uplink.status} · {uplink.margin_db} dB
              </span>
            </div>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
              <tbody>
                {ulRows.map(([k, v]) => (
                  <tr key={k} style={{ borderBottom: '1px solid rgba(255,255,255,0.06)' }}>
                    <td style={{ padding: '7px 4px', color: '#94a3b8' }}>{k}</td>
                    <td className="mono" style={{ padding: '7px 4px', textAlign: 'right', color: '#f8fafc', fontWeight: 500 }}>
                      {v}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}

