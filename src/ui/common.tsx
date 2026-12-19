import type { CSSProperties, ReactNode } from 'react';
import { ICON_BODIES, type IconName } from './icons.generated';
import type { GameState, Planet } from '../sim/types';
import { STRATA } from '../sim/types';

export function Icon({ name, size = 16, color = 'currentColor', style }: { name: IconName; size?: number; color?: string; style?: CSSProperties }) {
  return (
    <svg className="icon" width={size} height={size} viewBox="0 0 512 512" style={{ color, ...style }} dangerouslySetInnerHTML={{ __html: ICON_BODIES[name] }} />
  );
}

export const fmt = (n: number, d = 0): string => {
  const a = Math.abs(n);
  if (a >= 1e9) return (n / 1e9).toFixed(1) + 'B';
  if (a >= 1e6) return (n / 1e6).toFixed(1) + 'M';
  if (a >= 1e4) return (n / 1e3).toFixed(1) + 'k';
  return n.toFixed(d);
};
export const fmtPop = (millions: number) => (millions >= 1000 ? (millions / 1000).toFixed(2) + ' B' : millions >= 1 ? millions.toFixed(1) + ' M' : (millions * 1000).toFixed(0) + ' k');
export const pct = (x: number) => `${Math.round(x * 100)}%`;
export const signed = (n: number, d = 0) => (n >= 0 ? '+' : '') + fmt(n, d);

export function Chart({ series, width = 260, height = 70, colors = ['#7fe3ff'], labels, fill = true, min }: { series: number[][]; width?: number; height?: number; colors?: string[]; labels?: string[]; fill?: boolean; min?: number }) {
  const all = series.flat();
  if (all.length < 2) return <div className="chart-empty" style={{ width, height }}>Collecting data…</div>;
  const lo = min ?? Math.min(...all), hi = Math.max(...all);
  const span = hi - lo || 1;
  const pad = 4;
  return (
    <svg className="chart" width={width} height={height}>
      {[0.25, 0.5, 0.75].map((g) => <line key={g} x1={0} x2={width} y1={pad + (height - 2 * pad) * g} y2={pad + (height - 2 * pad) * g} className="grid" />)}
      {series.map((s, si) => {
        if (s.length < 2) return null;
        const pts = s.map((v, i) => [(i / (s.length - 1)) * width, pad + (1 - (v - lo) / span) * (height - 2 * pad)]);
        const d = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ');
        const c = colors[si % colors.length];
        return (
          <g key={si}>
            {fill && si === 0 && <path d={`${d} L${width},${height} L0,${height} Z`} fill={c} opacity={0.12} />}
            <path d={d} fill="none" stroke={c} strokeWidth={1.6} />
          </g>
        );
      })}
      <text x={width - 2} y={11} textAnchor="end" className="axis">{fmt(hi, hi < 10 ? 1 : 0)}</text>
      <text x={width - 2} y={height - 3} textAnchor="end" className="axis">{fmt(lo, lo < 10 ? 1 : 0)}</text>
      {labels && <text x={2} y={11} className="axis">{labels.join(' / ')}</text>}
    </svg>
  );
}

export function Bar({ value, max = 1, color = '#7fe3ff', height = 6 }: { value: number; max?: number; color?: string; height?: number }) {
  return <div className="bar" style={{ height }}><div style={{ width: `${Math.max(0, Math.min(100, (value / max) * 100))}%`, background: color }} /></div>;
}

export function Section({ title, children, right }: { title: string; children: ReactNode; right?: ReactNode }) {
  return (
    <div className="section">
      <div className="section-title"><span>{title}</span>{right}</div>
      {children}
    </div>
  );
}

export function Stat({ icon, label, value, sub, color, title }: { icon?: IconName; label?: string; value: ReactNode; sub?: ReactNode; color?: string; title?: string }) {
  return (
    <div className="stat" title={title}>
      {icon && <Icon name={icon} size={18} color={color ?? '#9fd8ff'} />}
      <div>
        {label && <div className="stat-label">{label}</div>}
        <div className="stat-value">{value}{sub && <span className="stat-sub">{sub}</span>}</div>
      </div>
    </div>
  );
}

export function planetSol(p: Planet) {
  let s = 0, n = 0;
  for (const st of STRATA) { s += p.pops[st].sol * p.pops[st].size; n += p.pops[st].size; }
  return n ? s / n : 0;
}

export function civColor(game: GameState, id: number | null) {
  return id === null ? '#8fa3bf' : game.civs[id]?.color ?? '#8fa3bf';
}

export function Diamond({ color, size = 12 }: { color: string; size?: number }) {
  return <span className="diamond" style={{ background: color, width: size, height: size }} />;
}
