import { Download, FileText, Plus } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ChartPanel } from '@/components/charts/chart.jsx';
import { Facts, PageHeader, Panel } from '@/components/panel.jsx';
import { ReadoutStrip } from '@/components/readout.jsx';
import { Button } from '@/components/ui/button.jsx';
import { Segmented, Switch, Tabs } from '@/components/ui/controls.jsx';
import { Field, Input, Select } from '@/components/ui/field.jsx';
import { Dialog, Drawer } from '@/components/ui/overlay.jsx';
import { Empty, Loaded, SkeletonRows } from '@/components/ui/states.jsx';
import { DataTable, Pager } from '@/components/ui/table.jsx';
import { api, download } from '@/lib/api.js';
import { DISTRICT_OPTIONS, districtName } from '@/lib/domain.js';
import { ago, cityOffset, dateTime, fullDate, label, num, signed } from '@/lib/format.js';
import { useGet, useSend } from '@/lib/query.js';
import { useCan } from '@/stores/auth.js';

export default function Reports() {
  const [params, setParams] = useSearchParams();
  const open = params.get('report');
  const [tab, setTab] = useState(open || params.get('tab') === 'reports' ? 'reports' : 'analytics');
  const [creating, setCreating] = useState(false);
  const canCreate = useCan('reports:create');
  const show = (code) => setParams(code ? { report: code } : {}, { replace: true });
  return (
    <>
      <PageHeader title="Analytics and reports" description="Explore the stored records, then keep a dated report that others can open and export." actions={canCreate && <Button variant="primary" onClick={() => setCreating(true)}><Plus aria-hidden />New report</Button>} />
      <Tabs label="Section" value={tab} onChange={setTab} tabs={[{ value: 'analytics', label: 'Analytics' }, { value: 'reports', label: 'Saved reports' }]}>
        {tab === 'analytics' ? <Analytics district0={params.get('district') ?? ''} /> : <Saved onOpen={show} />}
      </Tabs>
      <Drawer open={Boolean(open)} onOpenChange={() => show(null)} title="Report" className="w-[min(52rem,100vw)]">{open && <ReportView code={open} />}</Drawer>
      {creating && <CreateReport onClose={() => setCreating(false)} onCreated={(r) => { setCreating(false); setTab('reports'); show(r.code); }} />}
    </>
  );
}

const scaled = (key, by) => (row) => (row[key] === null || row[key] === undefined ? null : row[key] * by);
const metric = (key, name, unit, digits = 0, by = 1, better) => ({ key, name, unit, digits, better, read: scaled(key, by) });
const DOMAINS = {
  traffic: [metric('congestion', 'Congestion', '%', 1, 100, 'lower'), metric('averageSpeed', 'Average speed', 'km/h', 1, 1, 'higher'), metric('vehicles', 'Active vehicles', 'vehicles'), metric('volume', 'Volume', 'veh/h')],
  energy: [metric('demandKwh', 'Demand', 'MWh', 1, 0.001, 'lower'), metric('renewableKwh', 'Renewable supply', 'MWh', 1, 0.001, 'higher'), metric('solarKwh', 'Solar production', 'MWh', 1, 0.001, 'higher'), metric('renewableRatio', 'Renewable share', '%', 1, 100, 'higher'), metric('emissionsKg', 'Emissions', 't CO₂', 1, 0.001, 'lower')],
  environment: [metric('aqi', 'Air quality index', 'AQI', 0, 1, 'lower'), metric('pm25', 'PM2.5', 'µg/m³', 1, 1, 'lower'), metric('pm10', 'PM10', 'µg/m³', 1, 1, 'lower'), metric('co2', 'CO₂', 'ppm', 0, 1, 'lower'), metric('noise', 'Noise', 'dB', 1, 1, 'lower'), metric('temperature', 'Temperature', '°C', 1), metric('humidity', 'Humidity', '%', 0)],
};
const DOMAIN_OPTIONS = Object.keys(DOMAINS).map((value) => ({ value, label: label(value) }));

// Date inputs hold calendar days in the city's own time.
const toInput = (date) => new Date(date.getTime() + cityOffset() * 60e3).toISOString().slice(0, 10);
const dayStart = (value) => new Date(Date.parse(`${value}T00:00:00Z`) - cityOffset() * 60e3);
function useRange(days = 7) {
  const [range, setRange] = useState(() => ({ from: toInput(new Date(Date.now() - (days - 1) * 864e5)), to: toInput(new Date()) }));
  const params = useMemo(() => ({ from: dayStart(range.from).toISOString(), to: new Date(Math.min(Date.now(), dayStart(range.to).getTime() + 864e5)).toISOString() }), [range]);
  const set = (key) => (e) => e.target.value && setRange((r) => ({ ...r, [key]: e.target.value }));
  return { range, params, set, valid: range.from <= range.to };
}

function Analytics({ district0 }) {
  const [domain, setDomain] = useState('traffic');
  const [key, setKey] = useState('congestion');
  const [district, setDistrict] = useState(DISTRICT_OPTIONS.some((d) => d.value === district0) ? district0 : '');
  const [compare, setCompare] = useState(true);
  const { range, params, set, valid } = useRange();
  const query = useGet(valid ? `/analytics/${domain}` : null, { ...params, district, compare: compare ? 'previous' : undefined });
  const metrics = DOMAINS[domain];
  const m = metrics.find((x) => x.key === key) ?? metrics[0];
  const pick = (d) => { setDomain(d); setKey(DOMAINS[d][0].key); };
  const rows = useMemo(() => (d) => {
    const shift = Math.ceil((new Date(d.period.to) - new Date(d.period.from)) / 864e5) * 864e5;
    const at = (p, by = 0) => new Date(p.at).getTime() + by;
    const before = new Map((d.previous ?? []).map((p) => [at(p, shift), m.read(p)]));
    return d.points.map((p) => ({ x: at(p), now: m.read(p), before: d.previous?.length ? before.get(at(p)) ?? null : null }));
  }, [m]);
  const districts = useMemo(() => (d) => d.districts.map((x) => ({ name: districtName(x.district), value: m.read(x) })).sort((a, b) => b.value - a.value), [m]);
  const data = query.data?.domain === domain ? query.data : undefined;
  const shown = { ...query, data, isPending: !data && !query.isError };
  const series = [{ key: 'now', label: 'This period' }, ...(compare ? [{ key: 'before', label: 'Previous period', dashed: true, color: 'var(--color-muted)' }] : [])];
  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-end gap-x-3 gap-y-3">
        <Segmented label="Domain" value={domain} onChange={pick} options={DOMAIN_OPTIONS} />
        <Field label="From" error={valid ? undefined : 'Must be before the end date.'}>{(p) => <Input {...p} type="date" className="w-40" value={range.from} max={range.to} onChange={set('from')} />}</Field>
        <Field label="To">{(p) => <Input {...p} type="date" className="w-40" value={range.to} min={range.from} max={toInput(new Date())} onChange={set('to')} />}</Field>
        <Field label="District">{(p) => <Select {...p} className="w-48" placeholder="All districts" options={DISTRICT_OPTIONS} value={district} onChange={setDistrict} />}</Field>
        <div className="flex h-9 items-center gap-2.5"><Switch label="Compare with the previous period" checked={compare} onChange={setCompare} /><span className="text-sm">Compare with the previous period</span></div>
      </div>
      <ReadoutStrip label="Totals for the period" loading={shown.isPending} items={metrics.map((x) => {
        const [now, before] = [data?.totals && x.read(data.totals), data?.previousTotals && x.read(data.previousTotals)];
        const change = before ? ((now - before) / Math.abs(before)) * 100 : null;
        const flat = change !== null && Math.abs(change) < 0.5;
        return { label: x.name, value: num(now, x.digits), unit: x.unit, note: change === null || change === undefined ? 'No earlier records' : flat ? 'Same as before' : `${signed(change)}% on the previous period`, tone: change === null || flat || !x.better ? undefined : (change > 0) === (x.better === 'higher') ? 'success' : 'warning' };
      })} />
      <Segmented label="Indicator" value={m.key} onChange={setKey} options={metrics.map((x) => ({ value: x.key, label: x.name }))} className="max-w-full justify-self-start overflow-x-auto" />
      <div className="grid gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <ChartPanel key={m.key} title={`${m.name}${district ? `, ${districtName(district)}` : ''}`} note={`${m.unit}, per ${data?.unit ?? 'hour'}`} query={shown} select={rows} series={series} unit={m.unit} digits={m.digits} height={300} />
        <ChartPanel key={`${m.key}d`} title={`${m.name} by district`} note={`${m.unit}, for the period`} kind="bars" query={shown} select={districts} series={[{ key: 'value', label: m.name }]} unit={m.unit} digits={m.digits} />
      </div>
    </div>
  );
}

const TYPES = ['traffic', 'energy', 'environment', 'infrastructure', 'simulation'].map((value) => ({ value, label: label(value) }));
const period = (r) => (r.type === 'infrastructure' ? fullDate(r.createdAt) : `${fullDate(r.period.from)} to ${fullDate(r.period.to)}`);

function Saved({ onOpen }) {
  const [type, setType] = useState('');
  const [page, setPage] = useState(1);
  const query = useGet('/reports', { type, page, limit: 12 }, { withMeta: true });
  return (
    <Panel title="Saved reports" actions={<Select aria-label="Type" className="w-44" placeholder="All types" options={TYPES} value={type} onChange={(v) => { setType(v); setPage(1); }} />}>
      <Loaded query={query} isEmpty={(d) => !d.data.length} empty={<Empty icon={FileText} title={type ? 'No reports of this type' : 'No reports yet'}>Analysts and administrators can create reports from the stored records.</Empty>}>
        {({ data, meta }) => (
          <><DataTable caption="Saved reports" rows={data} onOpen={(r) => onOpen(r.code)} columns={[
            { key: 'title', label: 'Report' }, { key: 'type', label: 'Type', render: (r) => label(r.type) }, { key: 'period', label: 'Period', render: (r) => <span className="whitespace-nowrap">{period(r)}</span> }, { key: 'scope', label: 'Scope', render: (r) => (r.period.district ? districtName(r.period.district) : 'Whole city') }, { key: 'by', label: 'Created by', render: (r) => <span className="whitespace-nowrap text-muted">{r.createdByName}, {ago(r.createdAt)}</span> }, { key: 'code', label: 'Code', className: 'text-muted' },
          ]} /><Pager meta={meta} onPage={setPage} /></>
        )}
      </Loaded>
    </Panel>
  );
}

function ReportView({ code }) {
  const query = useGet(`/reports/${code}`, null, { placeholderData: undefined });
  const save = useSend((format) => download(`/reports/${code}/export.${format}`, `${code}.${format}`));
  return (
    <Loaded query={query} skeleton={<SkeletonRows rows={10} />}>
      {(r) => (
        <div className="grid gap-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div><h3 className="text-xl font-semibold">{r.title}</h3><p className="num mt-0.5 text-sm text-muted">{r.code}, {period(r)}. Created by {r.createdByName} on {dateTime(r.createdAt)}.</p></div>
            <div className="flex gap-2">{['csv', 'pdf'].map((f) => <Button key={f} size="sm" busy={save.isPending && save.variables === f} onClick={() => save.mutate(f)}><Download aria-hidden />{f.toUpperCase()}</Button>)}</div>
          </div>
          <Facts items={r.summary.map((s) => [s.label, s.value])} />
          <div className="rounded-lg border"><DataTable dense caption={r.title} rows={r.rows.slice(0, 60).map((cells, i) => ({ id: i, cells }))} columns={r.columns.map((name, i) => ({ key: name, label: name, align: r.rows.every((row) => typeof row[i] !== 'string' || row[i] === '') ? 'right' : undefined, render: ({ cells }) => <span className="whitespace-nowrap">{typeof cells[i] === 'number' ? num(cells[i], Number.isInteger(cells[i]) ? 0 : 1) : cells[i]}</span> }))} /></div>
          {r.rows.length > 60 && <p className="text-sm text-muted">Showing 60 of {num(r.rows.length)} rows. The exports contain all of them.</p>}
          <p className="text-sm text-muted">Synthetic data generated by the NEO CITY model. Not a measurement of any real place.</p>
        </div>
      )}
    </Loaded>
  );
}

function CreateReport({ onClose, onCreated }) {
  const [type, setType] = useState('traffic');
  const [district, setDistrict] = useState('');
  const [simulation, setSimulation] = useState('');
  const { range, params, set, valid } = useRange(30);
  const runs = useGet(type === 'simulation' ? '/simulations' : null, { status: 'completed', limit: 100 });
  const create = useSend(() => api.post('/reports', type === 'simulation' ? { type, simulation } : type === 'infrastructure' ? { type, district: district || undefined } : { type, ...params, district: district || undefined }), { refresh: ['/reports', '/analytics/activity'], onSuccess: onCreated, onError: () => {} });
  const ready = type === 'simulation' ? Boolean(simulation) : valid;
  return (
    <Dialog open onOpenChange={onClose} title="New report" description="A report is a fixed copy of the records at this moment." actions={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="primary" disabled={!ready} busy={create.isPending} onClick={() => create.mutate()}>Create report</Button></>}>
      <div className="grid gap-4">
        <Field label="Type">{(p) => <Select {...p} options={TYPES} value={type} onChange={setType} />}</Field>
        {type === 'simulation' ? <Field label="Simulation" hint={runs.data?.length === 0 ? 'There are no finished simulations yet.' : undefined}>{(p) => <Select {...p} placeholder="Choose a finished run" options={(runs.data ?? []).map((s) => ({ value: s.id, label: `${s.name}, ${s.code}` }))} value={simulation} onChange={setSimulation} />}</Field> : (
          <>
            {type !== 'infrastructure' && <div className="grid grid-cols-2 gap-3"><Field label="From" error={valid ? undefined : 'Must be before the end date.'}>{(p) => <Input {...p} type="date" value={range.from} max={range.to} onChange={set('from')} />}</Field><Field label="To">{(p) => <Input {...p} type="date" value={range.to} min={range.from} max={toInput(new Date())} onChange={set('to')} />}</Field></div>}
            <Field label="District">{(p) => <Select {...p} placeholder="All districts" options={DISTRICT_OPTIONS} value={district} onChange={setDistrict} />}</Field>
          </>
        )}
        {create.isError && <p role="alert" className="text-sm text-[#ff8a99]">{create.error.message}</p>}
      </div>
    </Dialog>
  );
}
