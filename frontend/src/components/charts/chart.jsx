import { Table2, ChartSpline } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Area, Bar, BarChart, CartesianGrid, Cell, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { clock, compact, day, num } from '@/lib/format.js';
import { useAuth } from '@/stores/auth.js';
import { Panel } from '../panel.jsx';
import { IconButton } from '../ui/button.jsx';
import { DataTable } from '../ui/table.jsx';
import { Empty, Loaded, Skeleton } from '../ui/states.jsx';

const color = (i) => `var(--color-series-${(i % 6) + 1})`;
const axis = { stroke: 'var(--color-line-strong)', tick: { fill: 'var(--color-muted)', fontSize: 12 }, tickLine: false };
const useMotion = () => !useAuth((s) => s.user?.preferences.reducedMotion) && !matchMedia('(prefers-reduced-motion: reduce)').matches;

export function Legend({ series }) {
  if (series.length < 2) return null;
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 px-4 pt-3 text-sm text-muted">
      {series.map((s, i) => <li key={s.key} className="flex items-center gap-1.5"><svg width="16" height="8" aria-hidden><line x1="0" y1="4" x2="16" y2="4" stroke={s.color ?? color(i)} strokeWidth="2.5" strokeDasharray={s.dashed ? '4 3' : undefined} /></svg>{s.label}</li>)}
    </ul>
  );
}

function Tip({ active, payload, title, series, digits, unit }) {
  if (!active || !payload?.length) return null;
  const row = payload[0].payload;
  return (
    <div className="num rounded-md border border-line-strong bg-raised px-3 py-2 text-sm shadow-pop">
      <p className="mb-1 text-muted">{title(row)}</p>
      {series.filter((s) => row[s.key] !== null && row[s.key] !== undefined).map((s) => (
        <p key={s.key} className="flex items-center justify-between gap-5"><span className="flex items-center gap-1.5"><span className="h-0.5 w-3" style={{ background: s.color ?? color(series.indexOf(s)) }} />{s.label}</span><span className="font-medium">{num(row[s.key], s.digits ?? digits)} {s.unit ?? unit}</span></p>
      ))}
    </div>
  );
}

// data: rows with `x` (time in ms, or a number). One unit and one axis per chart.
export function LineChart({ data, series, unit, digits = 0, time = true, xLabel, height = 240, area, domain, xTick, marker, label }) {
  const motion = useMotion();
  const span = data.length > 1 ? data.at(-1).x - data[0].x : 0;
  const format = xTick ?? (time ? (span > 2 * 864e5 ? day : clock) : (v) => num(v));
  return (
    <div role="img" aria-label={`${label}. ${data.length} points. Use the table view for exact values.`}>
      <ResponsiveContainer width="100%" height={height}>
        <ComposedChart data={data} margin={{ top: 12, right: 22, bottom: xLabel ? 18 : 4, left: 0 }}>
          <CartesianGrid vertical={false} stroke="var(--color-line)" />
          <XAxis dataKey="x" type="number" domain={['dataMin', 'dataMax']} tickFormatter={format} minTickGap={48} {...axis} label={xLabel && { value: xLabel, position: 'insideBottom', offset: -8, fill: 'var(--color-muted)', fontSize: 12 }} />
          <YAxis width={48} tickFormatter={(v) => compact(v)} domain={domain ?? [area ? 0 : 'auto', 'auto']} {...axis} axisLine={false} />
          <Tooltip cursor={{ stroke: 'var(--color-muted)', strokeWidth: 1 }} isAnimationActive={false} content={<Tip series={series} unit={unit} digits={digits} title={(row) => (time ? `${day(row.x)}, ${clock(row.x)}` : `${format(row.x)}${xLabel ? ` ${xLabel.toLowerCase()}` : ''}`)} />} />
          {marker !== undefined && <ReferenceLine x={marker} stroke="var(--color-text)" strokeWidth={1} />}
          {area && <Area dataKey={series[0].key} type="monotone" stroke="none" fill={color(0)} fillOpacity={0.12} isAnimationActive={false} tooltipType="none" />}
          {series.map((s, i) => <Line key={s.key} dataKey={s.key} name={s.label} type="monotone" stroke={s.color ?? color(i)} strokeWidth={2} strokeDasharray={s.dashed ? '5 4' : undefined} dot={false} activeDot={{ r: 4, stroke: 'var(--color-panel)', strokeWidth: 2 }} isAnimationActive={motion} animationDuration={450} connectNulls />)}
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

// Horizontal bars, because the categories are names.
export function BarList({ data, unit, digits = 0, series = [{ key: 'value', label: 'Value' }], stacked, onSelect, label, tone }) {
  const motion = useMotion();
  const longest = Math.max(...data.map((d) => d.name.length));
  return (
    <div role="img" aria-label={`${label}. Use the table view for exact values.`}>
      <ResponsiveContainer width="100%" height={data.length * (series.length > 1 && !stacked ? 14 + series.length * 14 : 34) + 34}>
        <BarChart layout="vertical" data={data} margin={{ top: 8, right: 20, bottom: 0, left: 0 }} barGap={2} barCategoryGap="28%" onClick={onSelect && ((e) => e?.activeLabel && onSelect(data.find((d) => d.name === e.activeLabel)))}>
          <CartesianGrid horizontal={false} stroke="var(--color-line)" />
          <XAxis type="number" tickFormatter={compact} {...axis} axisLine={false} />
          <YAxis type="category" dataKey="name" width={Math.min(170, longest * 6.6 + 14)} {...axis} axisLine={false} tick={{ fill: 'var(--color-text)', fontSize: 12.5 }} />
          <Tooltip cursor={{ fill: 'var(--color-raised)', opacity: 0.6 }} isAnimationActive={false} content={<Tip series={series} unit={unit} digits={digits} title={(row) => row.name} />} />
          {series.map((s, i) => (
            <Bar key={s.key} dataKey={s.key} name={s.label} stackId={stacked ? 'a' : undefined} fill={s.color ?? color(i)} stroke={stacked ? 'var(--color-panel)' : undefined} strokeWidth={stacked ? 1 : 0} radius={stacked && i < series.length - 1 ? 0 : [0, 3, 3, 0]} maxBarSize={18} isAnimationActive={motion} animationDuration={450}>
              {tone && data.map((d) => <Cell key={d.name} fill={tone(d)} />)}
            </Bar>
          ))}
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

// Panel with a chart, its legend, a table view of the same rows and every query state.
export function ChartPanel({ title, note, query, select = (d) => d, kind = 'line', series, unit, digits = 0, time = true, xLabel, actions, className, height = 240, ...chart }) {
  const [table, setTable] = useState(false);
  const data = useMemo(() => (query.data === undefined ? [] : select(query.data)), [query.data, select]);
  const columns = [
    { key: 'first', label: kind === 'bars' ? 'Name' : (xLabel ?? 'Time'), render: (r) => (kind === 'bars' ? r.name : time ? `${day(r.x)}, ${clock(r.x)}` : (chart.xTick?.(r.x) ?? num(r.x))) },
    ...series.map((s) => ({ key: s.key, label: `${s.label}${(s.unit ?? unit) ? ` (${s.unit ?? unit})` : ''}`, align: 'right', render: (r) => num(r[s.key], s.digits ?? digits) })),
  ];
  return (
    <Panel title={title} note={note ?? unit} className={className} bodyClassName="flex flex-col" actions={<>{actions}<IconButton label={table ? 'Show chart' : 'Show as table'} icon={table ? ChartSpline : Table2} size="icon-sm" aria-pressed={table} onClick={() => setTable(!table)} /></>}>
      <Loaded query={query} skeleton={<div className="p-4"><Skeleton className="h-52" /></div>}>
        {() => (data.length === 0 ? <Empty title="No records in this period">Choose a longer period or a different district.</Empty> : table ? (
          <div className="overflow-y-auto" style={{ maxHeight: height + 40 }}><DataTable dense caption={title} columns={columns} rows={data} rowKey={(r) => r.name ?? r.x} /></div>
        ) : (
          <>
            <Legend series={series} />
            <div className="flex flex-1 flex-col justify-center pr-1 pb-2">{kind === 'bars' ? <BarList label={title} data={data} series={series} unit={unit} digits={digits} {...chart} /> : <LineChart label={title} data={data} series={series} unit={unit} digits={digits} time={time} xLabel={xLabel} height={height} {...chart} />}</div>
          </>
        ))}
      </Loaded>
    </Panel>
  );
}
export const timePoints = (d) => d.points.map((p) => ({ ...p, x: new Date(p.at).getTime() }));
