import React from 'react';
import { Award, CheckCircle2, AlertTriangle, Download } from 'lucide-react';

export default function ValidationView({ validationCases = [], onExportGeoJson, onExportJson }) {
  return (
    <div style={{ padding: '86px 24px 28px', height: '100vh', overflowY: 'auto' }}>
      <div style={{ maxWidth: 1280, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div className="glass-panel" style={{ padding: 18, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
          <div>
            <h3 style={{ fontSize: 16, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 8 }}>
              <Award size={18} color="#38bdf8" /> 3GPP TR 38.821 Reference Case Validation
            </h3>
            <p style={{ fontSize: 12, color: '#94a3b8', marginTop: 4 }}>
              Cross-checking solver geometry, FSPL, propagation delay, and DL SNR against published 3GPP TR 38.821 benchmarks.
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              onClick={onExportGeoJson}
              className="glass-panel-interactive mono"
              style={{ padding: '8px 12px', fontSize: 11, color: '#10b981', display: 'flex', alignItems: 'center', gap: 6 }}
            >
              <Download size={13} /> Export Coverage GeoJSON
            </button>
            <button
              onClick={onExportJson}
              className="glass-panel-interactive mono"
              style={{ padding: '8px 12px', fontSize: 11, color: '#38bdf8', display: 'flex', alignItems: 'center', gap: 6 }}
            >
              <Download size={13} /> Export Full Report JSON
            </button>
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(380px, 1fr))', gap: 16 }}>
          {validationCases.map((vc) => (
            <div key={vc.id} className="glass-panel" style={{ padding: 18 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8, marginBottom: 10 }}>
                <div>
                  <div className="mono" style={{ fontSize: 10, color: '#38bdf8' }}>{vc.standard}</div>
                  <div style={{ fontSize: 14, fontWeight: 600, marginTop: 2 }}>{vc.name}</div>
                </div>
                <span
                  className="mono"
                  style={{
                    fontSize: 10,
                    fontWeight: 700,
                    padding: '3px 8px',
                    borderRadius: 999,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 4,
                    color: vc.within_tolerance ? '#10b981' : '#f59e0b',
                    background: vc.within_tolerance ? 'rgba(16,185,129,0.14)' : 'rgba(245,158,11,0.14)',
                  }}
                >
                  {vc.within_tolerance ? <CheckCircle2 size={11} /> : <AlertTriangle size={11} />}
                  {vc.within_tolerance ? 'MATCH' : 'CHECK'}
                </span>
              </div>

              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid rgba(255,255,255,0.1)', color: '#94a3b8' }}>
                    <th style={{ padding: '6px 4px', textAlign: 'left' }}>Metric</th>
                    <th style={{ padding: '6px 4px', textAlign: 'right' }}>3GPP Ref</th>
                    <th style={{ padding: '6px 4px', textAlign: 'right' }}>Computed</th>
                    <th style={{ padding: '6px 4px', textAlign: 'right' }}>Delta</th>
                  </tr>
                </thead>
                <tbody>
                  {vc.metrics.map((m) => (
                    <tr key={m.metric} style={{ borderBottom: '1px solid rgba(255,255,255,0.06)' }}>
                      <td style={{ padding: '6px 4px', color: '#cbd5e1' }}>{m.metric}</td>
                      <td className="mono" style={{ padding: '6px 4px', textAlign: 'right' }}>{m.expected}</td>
                      <td className="mono" style={{ padding: '6px 4px', textAlign: 'right', color: '#38bdf8' }}>{m.computed}</td>
                      <td className="mono" style={{ padding: '6px 4px', textAlign: 'right', color: Math.abs(m.delta) < 1 ? '#10b981' : '#f59e0b' }}>
                        {m.delta >= 0 ? `+${m.delta}` : m.delta}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

