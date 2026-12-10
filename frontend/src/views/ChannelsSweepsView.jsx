import React from 'react';
import { Radio, TrendingUp } from 'lucide-react';
import { LineChart } from '../components/SvgCharts';

export default function ChannelsSweepsView({ evaluation, sweeps }) {
  if (!evaluation) return null;
  const channels = evaluation.nr_channels || [];
  const elSweep = sweeps?.elevation_sweep || [];
  const altSweep = sweeps?.altitude_sweep || [];

  return (
    <div style={{ padding: '86px 24px 28px', height: '100vh', overflowY: 'auto' }}>
      <div style={{ maxWidth: 1280, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 16 }}>
        {/* NR Physical Channels */}
        <div className="glass-panel" style={{ padding: 18 }}>
          <h3 style={{ fontSize: 15, fontWeight: 600, marginBottom: 12, display: 'flex', alignItems: 'center', gap: 8 }}>
            <Radio size={15} color="#38bdf8" /> 5G NR Physical Channels Evaluation (SSB, PDCCH, PDSCH, PRACH, PUCCH, PUSCH)
          </h3>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
              <thead>
                <tr style={{ borderBottom: '1px solid rgba(255,255,255,0.12)', color: '#94a3b8', textAlign: 'left' }}>
                  <th style={{ padding: '8px 6px' }}>Channel</th>
                  <th style={{ padding: '8px 6px' }}>Dir</th>
                  <th style={{ padding: '8px 6px' }}>Purpose</th>
                  <th style={{ padding: '8px 6px', textAlign: 'right' }}>Target SINR</th>
                  <th style={{ padding: '8px 6px', textAlign: 'right' }}>Achieved SINR</th>
                  <th style={{ padding: '8px 6px', textAlign: 'right' }}>Margin</th>
                  <th style={{ padding: '8px 6px', textAlign: 'right' }}>Status</th>
                </tr>
              </thead>
              <tbody>
                {channels.map((ch) => (
                  <tr key={ch.channel} style={{ borderBottom: '1px solid rgba(255,255,255,0.06)' }}>
                    <td className="mono" style={{ padding: '8px 6px', fontWeight: 700, color: '#f8fafc' }}>{ch.channel}</td>
                    <td className="mono" style={{ padding: '8px 6px', color: ch.direction === 'DL' ? '#38bdf8' : '#f59e0b' }}>
                      {ch.direction}
                    </td>
                    <td style={{ padding: '8px 6px', color: '#cbd5e1' }}>{ch.purpose}</td>
                    <td className="mono" style={{ padding: '8px 6px', textAlign: 'right' }}>{ch.target_sinr_db} dB</td>
                    <td className="mono" style={{ padding: '8px 6px', textAlign: 'right' }}>{ch.achieved_sinr_db} dB</td>
                    <td className="mono" style={{ padding: '8px 6px', textAlign: 'right', color: ch.margin_db >= 0 ? '#10b981' : '#ef4444' }}>
                      {ch.margin_db >= 0 ? `+${ch.margin_db}` : ch.margin_db} dB
                    </td>
                    <td style={{ padding: '8px 6px', textAlign: 'right' }}>
                      <span
                        className="mono"
                        style={{
                          fontSize: 10,
                          fontWeight: 700,
                          padding: '2px 7px',
                          borderRadius: 6,
                          color: ch.status === 'PASS' ? '#10b981' : '#ef4444',
                          background: ch.status === 'PASS' ? 'rgba(16,185,129,0.14)' : 'rgba(239,68,68,0.14)',
                        }}
                      >
                        {ch.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Elevation & Altitude Sweep Charts */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(460px, 1fr))', gap: 16 }}>
          <div className="glass-panel" style={{ padding: 18 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
              <h4 style={{ fontSize: 14, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 6 }}>
                <TrendingUp size={14} color="#38bdf8" /> SINR vs. Elevation Angle (5°–90°)
              </h4>
              <span className="mono" style={{ fontSize: 11, color: '#94a3b8' }}>
                <span style={{ color: '#38bdf8' }}>■ DL</span> · <span style={{ color: '#f59e0b' }}>■ UL</span>
              </span>
            </div>
            <LineChart
              data={elSweep}
              xKey="elevation_deg"
              xLabel="Elevation Angle (deg)"
              yUnit="dB"
              series={[
                { key: 'dl_sinr_db', label: 'DL SINR (dB)', color: '#38bdf8' },
                { key: 'ul_sinr_db', label: 'UL SINR (dB)', color: '#f59e0b' },
              ]}
            />
          </div>

          <div className="glass-panel" style={{ padding: 18 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
              <h4 style={{ fontSize: 14, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 6 }}>
                <TrendingUp size={14} color="#10b981" /> Throughput vs. Elevation Angle
              </h4>
              <span className="mono" style={{ fontSize: 11, color: '#94a3b8' }}>
                <span style={{ color: '#10b981' }}>■ DL Mbps</span> · <span style={{ color: '#a855f7' }}>■ UL Mbps</span>
              </span>
            </div>
            <LineChart
              data={elSweep}
              xKey="elevation_deg"
              xLabel="Elevation Angle (deg)"
              yUnit="Mbps"
              series={[
                { key: 'dl_throughput_mbps', label: 'DL Throughput (Mbps)', color: '#10b981' },
                { key: 'ul_throughput_mbps', label: 'UL Throughput (Mbps)', color: '#a855f7' },
              ]}
            />
          </div>

          <div className="glass-panel" style={{ padding: 18 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
              <h4 style={{ fontSize: 14, fontWeight: 600 }}>One-Way Delay vs. Altitude (LEO → MEO → GEO)</h4>
              <span className="mono" style={{ fontSize: 11, color: '#38bdf8' }}>ms</span>
            </div>
            <LineChart
              data={altSweep}
              xKey="altitude_km"
              xLabel="Altitude (km)"
              yUnit="ms"
              series={[{ key: 'one_way_delay_ms', label: 'One-way Delay (ms)', color: '#38bdf8' }]}
            />
          </div>

          <div className="glass-panel" style={{ padding: 18 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
              <h4 style={{ fontSize: 14, fontWeight: 600 }}>DL SINR vs. Altitude (LEO → MEO → GEO)</h4>
              <span className="mono" style={{ fontSize: 11, color: '#f59e0b' }}>dB</span>
            </div>
            <LineChart
              data={altSweep}
              xKey="altitude_km"
              xLabel="Altitude (km)"
              yUnit="dB"
              series={[{ key: 'dl_sinr_db', label: 'DL SINR (dB)', color: '#f59e0b' }]}
            />
          </div>
        </div>
      </div>
    </div>
  );
}

