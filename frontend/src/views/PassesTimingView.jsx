import React from 'react';
import { Clock, Waves, Compass } from 'lucide-react';
import { LineChart } from '../components/SvgCharts';

export default function PassesTimingView({ evaluation, passData }) {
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
              <span style={{ fontSize: 14, fontWeight: 600 }}>Overhead Pass & Handover Summary</span>
            </div>
            <div className="mono" style={{ fontSize: 12, color: '#cbd5e1', display: 'flex', gap: 20 }}>
              <span>Visibility Window: <strong>{Math.round(passData.pass_duration_sec / 60)} min</strong></span>
              <span>Peak Elevation: <strong>{passData.max_elevation_deg}°</strong></span>
              <span>Est. Handovers: <strong>{passData.handover_events}</strong></span>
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
              xLabel="Time from Peak Pass (s)"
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
              xLabel="Time from Peak Pass (s)"
              yUnit="kHz"
              series={[{ key: 'doppler_khz', label: 'Doppler (kHz)', color: '#f59e0b' }]}
            />
          </div>
        </div>
      </div>
    </div>
  );
}

