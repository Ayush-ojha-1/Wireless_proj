import React from 'react';

export function LineChart({ data = [], xKey, series = [], height = 220, xLabel = '', yUnit = '' }) {
  if (!data.length || !series.length) return null;

  const width = 560;
  const pad = { top: 18, right: 20, bottom: 34, left: 52 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const allVals = [];
  data.forEach((d) => series.forEach((s) => allVals.push(Number(d[s.key] ?? 0))));
  let minY = Math.min(...allVals);
  let maxY = Math.max(...allVals);
  if (minY === maxY) {
    minY -= 1;
    maxY += 1;
  }
  const yPad = (maxY - minY) * 0.1;
  minY -= yPad;
  maxY += yPad;

  const getX = (idx) => pad.left + (idx / Math.max(1, data.length - 1)) * plotW;
  const getY = (val) => pad.top + plotH - ((val - minY) / (maxY - minY)) * plotH;

  const yTicks = 4;
  const ticks = Array.from({ length: yTicks + 1 }, (_, i) => minY + (i / yTicks) * (maxY - minY));

  return (
    <svg viewBox={`0 0 ${width} ${height}`} style={{ width: '100%', height: 'auto', display: 'block' }}>
      {/* Grid & Y axis */}
      {ticks.map((t, i) => {
        const y = getY(t);
        return (
          <g key={i}>
            <line x1={pad.left} y1={y} x2={width - pad.right} y2={y} stroke="rgba(255,255,255,0.08)" strokeDasharray="3 3" />
            <text x={pad.left - 8} y={y + 3} textAnchor="end" fill="#94a3b8" fontSize="10" fontFamily="JetBrains Mono, monospace">
              {t.toFixed(1)}
            </text>
          </g>
        );
      })}

      {/* X axis labels */}
      {data.map((d, idx) => {
        if (data.length > 8 && idx % 2 !== 0 && idx !== data.length - 1) return null;
        const x = getX(idx);
        return (
          <text key={idx} x={x} y={height - 10} textAnchor="middle" fill="#94a3b8" fontSize="10" fontFamily="JetBrains Mono, monospace">
            {d[xKey]}
          </text>
        );
      })}
      {xLabel && (
        <text x={pad.left + plotW / 2} y={height - 1} textAnchor="middle" fill="#64748b" fontSize="9">
          {xLabel} {yUnit ? `(${yUnit})` : ''}
        </text>
      )}

      {/* Series lines & dots */}
      {series.map((s) => {
        const pts = data.map((d, idx) => `${getX(idx)},${getY(Number(d[s.key] ?? 0))}`).join(' ');
        return (
          <g key={s.key}>
            <polyline fill="none" stroke={s.color} strokeWidth="2.2" points={pts} />
            {data.map((d, idx) => (
              <circle
                key={idx}
                cx={getX(idx)}
                cy={getY(Number(d[s.key] ?? 0))}
                r="3.2"
                fill={s.color}
                stroke="#050811"
                strokeWidth="1"
              >
                <title>{`${s.label}: ${d[s.key]} (${xKey}: ${d[xKey]})`}</title>
              </circle>
            ))}
          </g>
        );
      })}
    </svg>
  );
}

