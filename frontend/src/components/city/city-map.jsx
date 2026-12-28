import { Maximize, Minus, Plus } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { cn } from '@/lib/cn.js';
import { congestionColor, congestionLevel, rampColor } from '@/lib/domain.js';
import { IconButton } from '../ui/button.jsx';

const GROUND = { garden: '#10201f', campus: '#122120', plaza: '#141e2c', parking: '#111a27', park: '#12281f', yard: '#161c25' };
const SENSOR_COLORS = { online: 'var(--color-success)', degraded: 'var(--color-warning)', offline: 'var(--color-danger)' };
const rect = (b) => {
  const [c, s] = [Math.cos(b.rotation), -Math.sin(b.rotation)];
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => { const [x, z] = [(u * b.width) / 2, (v * b.depth) / 2]; return `${(b.x + x * c - z * s).toFixed(1)},${(b.z + x * s + z * c).toFixed(1)}`; }).join(' ');
};

// The city in plan. Used for sensor and heat maps, and as the fallback when WebGL is unavailable.
// onPoint({ x, z }) reports clicks as a position, with `point` marking the chosen one.
// roads / buildings / blocks: code -> CSS colour. field: { cols, rows, cell, x0, z0, color(i) }.
export function CityMap({ city, roads, buildings, blocks, sensors, selected, onSelect, onPoint, point, decorative, cover, controls = 'top-3', className, label = 'Map of Neo City', children }) {
  const svg = useRef(null);
  const drag = useRef(null);
  const { minX, maxX, minZ, maxZ } = city.bounds;
  const home = useMemo(() => ({ x: minX - 20, y: minZ - 20, w: maxX - minX + 40, h: maxZ - minZ + 40 }), [minX, maxX, minZ, maxZ]);
  const [view, setView] = useState(home);
  const zoom = (factor, cx = view.x + view.w / 2, cy = view.y + view.h / 2) => setView((v) => {
    const w = Math.min(home.w, Math.max(home.w / 12, v.w * factor));
    const k = w / v.w;
    return clamp({ x: cx - (cx - v.x) * k, y: cy - (cy - v.y) * k, w, h: v.h * k });
  });
  const clamp = (v) => ({ ...v, x: Math.min(home.x + home.w - v.w, Math.max(home.x, v.x)), y: Math.min(home.y + home.h - v.h, Math.max(home.y, v.y)) });
  const toWorld = (e) => new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.current.getScreenCTM().inverse());

  // React attaches wheel listeners as passive, which cannot stop the page from scrolling.
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;
  useEffect(() => {
    if (decorative) return undefined;
    const node = svg.current;
    const wheel = (e) => { if (!e.ctrlKey && !e.metaKey && document.activeElement !== node) return; e.preventDefault(); const p = toWorld(e); zoomRef.current(e.deltaY > 0 ? 1.18 : 0.85, p.x, p.y); };
    node.addEventListener('wheel', wheel, { passive: false });
    return () => node.removeEventListener('wheel', wheel);
  }, [decorative]);

  const pick = (kind, code) => (onSelect ? { onClick: () => { if (!drag.current?.moved) onSelect({ kind, code }); }, style: { cursor: 'pointer' } } : {});
  const base = useMemo(() => ({
    river: city.river.path.map((p) => p.join(',')).join(' '),
    rail: city.rail.path.map((p) => p.join(',')).join(' '),
    buildings: city.buildings.map((b) => [b, rect(b)]),
  }), [city]);
  const isSelected = (kind, code) => selected?.kind === kind && selected.code === code;

  return (
    <div className={cn('relative overflow-hidden bg-bg', className)}>
      <svg ref={svg} viewBox={`${view.x} ${view.y} ${view.w} ${view.h}`} preserveAspectRatio={cover ? 'xMidYMid slice' : 'xMidYMid meet'} className="block size-full touch-pan-y focus-visible:-outline-offset-2" {...(decorative ? { 'aria-hidden': true } : { role: 'group', 'aria-label': `${label}. Use plus, minus and arrow keys to move.`, tabIndex: 0 })}
        onKeyDown={decorative ? undefined : (e) => {
          const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
          if (e.key === '+' || e.key === '=') zoom(0.8); else if (e.key === '-') zoom(1.25); else if (e.key === '0') setView(home);
          else if (step) setView((v) => clamp({ ...v, x: v.x + step[0] * v.w * 0.12, y: v.y + step[1] * v.h * 0.12 })); else return;
          e.preventDefault();
        }}
        onClick={onPoint && ((e) => { if (!drag.current?.moved) { const p = toWorld(e); onPoint({ x: Math.round(p.x), z: Math.round(p.y) }); } })}
        onPointerDown={decorative ? undefined : (e) => { drag.current = { x: e.clientX, y: e.clientY, view, moved: false }; }}
        onPointerMove={decorative ? undefined : (e) => {
          const d = drag.current;
          if (!d || !e.buttons || e.pointerType === 'touch') return;
          if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 4) d.moved = true;
          const scale = 1 / svg.current.getScreenCTM().a;
          if (d.moved) setView(clamp({ ...d.view, x: d.view.x - (e.clientX - d.x) * scale, y: d.view.y - (e.clientY - d.y) * scale }));
        }}>
        <polyline points={base.river} fill="none" stroke="#0e2a42" strokeWidth={city.river.width} />
        {city.blocks.map((b) => <rect key={b.code} x={b.x - b.width / 2} y={b.z - b.depth / 2} width={b.width} height={b.depth} rx="3" transform={`rotate(${(b.angle * 180) / Math.PI} ${b.x} ${b.z})`} fill={blocks?.[b.district] ?? GROUND[b.ground]} fillOpacity={blocks ? 0.6 : 1} />)}
        <polyline points={base.rail} fill="none" stroke="#3a4c66" strokeWidth="3" strokeDasharray="9 5" />
        {children}
        {city.roads.map((r) => {
          const on = isSelected('road', r.code);
          return (
            <g key={r.code} {...pick('road', r.code)}>
              {on && <line x1={r.a.x} y1={r.a.z} x2={r.b.x} y2={r.b.z} stroke="var(--color-text)" strokeWidth={r.width * 0.75 + 7} strokeLinecap="round" />}
              <line x1={r.a.x} y1={r.a.z} x2={r.b.x} y2={r.b.z} stroke={roads?.[r.code] ?? (r.status === 'closed' ? 'var(--color-danger)' : '#2b3b52')} strokeWidth={r.width * (roads ? 0.75 : 0.6)} strokeLinecap="round" strokeDasharray={r.status === 'closed' ? '10 12' : undefined}>{!decorative && <title>{r.name}</title>}</line>
            </g>
          );
        })}
        {base.buildings.map(([b, points]) => <polygon key={b.code} points={points} fill={buildings?.[b.code] ?? '#22324a'} stroke={isSelected('building', b.code) ? 'var(--color-text)' : '#0a111d'} strokeWidth={isSelected('building', b.code) ? 4 : 1} {...pick('building', b.code)}>{!decorative && <title>{b.name}</title>}</polygon>)}
        {point && <g><circle cx={point.x} cy={point.z} r={view.w / 60} fill="none" stroke="var(--color-primary)" strokeWidth={view.w / 260} /><circle cx={point.x} cy={point.z} r={view.w / 220} fill="var(--color-primary)" /></g>}
        {sensors?.map((s) => (
          <g key={s.code} {...pick('sensor', s.code)}>
            <circle cx={s.x} cy={s.z} r={Math.max(9, view.w / 60)} fill="transparent" />
            <circle cx={s.x} cy={s.z} r={isSelected('sensor', s.code) ? Math.max(6, view.w / 90) : Math.max(4, view.w / 150)} fill={s.color ?? SENSOR_COLORS[s.status]} stroke={isSelected('sensor', s.code) ? 'var(--color-text)' : '#070b14'} strokeWidth={view.w / 550}><title>{`${s.name}, ${s.status}`}</title></circle>
          </g>
        ))}
      </svg>
      {!decorative && (
        <div className={cn('absolute right-3 grid rounded-md border border-line-strong bg-panel/95', controls)}>
          <IconButton label="Zoom in" side="left" size="icon-sm" icon={Plus} onClick={() => zoom(0.7)} /><IconButton label="Zoom out" side="left" size="icon-sm" icon={Minus} onClick={() => zoom(1.4)} /><IconButton label="Show the whole city" side="left" size="icon-sm" icon={Maximize} onClick={() => setView(home)} />
        </div>
      )}
    </div>
  );
}

export const roadColors = (states) => Object.fromEntries(Object.entries(states).map(([code, r]) => [code, congestionColor(r.congestion)]));

export function RampLegend({ ramp, low, high, title, className }) {
  return (
    <div className={cn('text-sm', className)}>
      {title && <p className="mb-1 text-muted">{title}</p>}
      <div className="h-2 rounded-full" style={{ background: `linear-gradient(90deg, ${[0, 0.25, 0.5, 0.75, 1].map((t) => rampColor(ramp, t)).join(',')})` }} />
      <div className="num mt-1 flex justify-between gap-6 text-xs text-muted"><span>{low}</span><span>{high}</span></div>
    </div>
  );
}
export const CongestionLegend = ({ className }) => <RampLegend className={className} ramp="congestion" title="Congestion (time lost against free flow)" low={congestionLevel(0)} high={congestionLevel(1)} />;
