import React from 'react';
import { CheckCircle2, AlertTriangle, Download, ArrowDownUp } from 'lucide-react';

export default function LinkBudgetView({ evaluation, scenario, onExportJson, onExportCsv }) {
  if (!evaluation) return null;

  const { geometry, losses, downlink, uplink, verdict, timing_and_doppler } = evaluation;
  const isPass = verdict.overall === 'PASS';

  const dlRows = [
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
    ['UE EIRP', `${uplink.ue_eirp_dbw} dBW`],
    ['Total Propagation Loss', `-${losses.total_prop_loss_db} dB`],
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
                {scenario.orbit_type} · {scenario.altitude_km} km · El {scenario.elevation_deg}° · {scenario.freq_ghz} GHz ·{' '}
                Slant Range {geometry.slant_range_km} km · One-way Delay {timing_and_doppler.one_way_delay_ms} ms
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

