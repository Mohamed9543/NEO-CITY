import { useMemo, useState } from 'react';
import { ChartPanel, timePoints } from '@/components/charts/chart.jsx';
import { LiveCity } from '@/components/city/live-city.jsx';
import { ObjectDetails } from '@/components/city/object-details.jsx';
import { PageHeader, Panel } from '@/components/panel.jsx';
import { usePeriod } from '@/components/period.jsx';
import { ReadoutStrip } from '@/components/readout.jsx';
import { Badge, StatusBadge } from '@/components/ui/badge.jsx';
import { Segmented } from '@/components/ui/controls.jsx';
import { SearchInput, Select } from '@/components/ui/field.jsx';
import { Drawer } from '@/components/ui/overlay.jsx';
import { Empty, ErrorState, Loaded } from '@/components/ui/states.jsx';
import { DataTable, Pager } from '@/components/ui/table.jsx';
import { ScenarioForm } from '@/features/simulations/scenario-form.jsx';
import { congestionColor, congestionLevel, DISTRICT_OPTIONS, districtName } from '@/lib/domain.js';
import { num, pct } from '@/lib/format.js';
import { useGet } from '@/lib/query.js';

const CONGESTION = [{ key: 'congestion', label: 'Congestion', digits: 1 }];
const SPEED = [{ key: 'averageSpeed', label: 'Average speed', digits: 1 }];
const asPercent = (d) => timePoints(d).map((p) => ({ x: p.x, congestion: p.congestion * 100 }));

export default function Traffic() {
  const overview = useGet('/traffic/overview', null, { refetchInterval: 20e3 });
  const t = overview.data;
  const period = usePeriod('7');
  const history = useGet('/analytics/traffic', period.params);
  const [selected, setSelected] = useState(null);
  if (overview.isError && !t) return <ErrorState error={overview.error} onRetry={overview.refetch} />;
  const items = t ? [
    { label: 'Active vehicles', value: num(t.activeVehicles) },
    { label: 'Average speed', value: num(t.averageSpeed), unit: 'km/h' },
    { label: 'Congestion', value: pct(t.congestion), note: congestionLevel(t.congestion), tone: t.congestion < 0.3 ? 'success' : t.congestion < 0.5 ? 'warning' : 'danger' },
    { label: 'Travel time', value: `${num(t.travelTimeIndex, 2)}×`, note: 'Against an empty road' },
    { label: 'Incidents', value: num(t.incidents.length), note: `${num(t.closedRoads)} roads closed`, tone: t.incidents.length ? 'warning' : undefined },
  ] : ['Active vehicles', 'Average speed', 'Congestion', 'Travel time', 'Incidents'].map((label) => ({ label }));
  return (
    <>
      <PageHeader title="Traffic" description="Modelled flow on every road segment. Select a road on the map or in the table for details." />
      <ReadoutStrip label="Traffic indicators" items={items} loading={!t} />
      <div className="mt-4 grid gap-4 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <Panel title="Congestion now" bodyClassName="overflow-hidden rounded-b-lg"><LiveCity view="traffic" className="h-104" selected={selected} onPick={setSelected} /></Panel>
        <Panel title="Try a change" note="Runs the traffic engine on the current network" bodyClassName="p-4"><ScenarioForm type="traffic" only={['trafficChange', 'hour', 'closedRoads', 'incidentRoad', 'cycleSeconds']} /></Panel>
      </div>
      {t?.incidents.length > 0 && (
        <Panel title="Incidents" className="mt-4"><ul>{t.incidents.map((i) => <li key={i.code} className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-2.5 last:border-0"><span><button type="button" className="font-medium hover:text-primary" onClick={() => setSelected({ kind: 'road', code: i.code })}>{i.name}</button><span className="ml-2 text-sm text-muted">{districtName(i.district)}</span></span><StatusBadge status={i.status} /></li>)}</ul></Panel>
      )}
      <Network onOpen={setSelected} />
      <div className="mt-6 mb-3 flex flex-wrap items-center justify-between gap-3"><h2 className="text-lg font-semibold">History</h2>{period.controls}</div>
      <div className="grid gap-4 lg:grid-cols-2">
        <ChartPanel title="Congestion" note="Time lost against free flow, %" query={history} select={asPercent} series={CONGESTION} unit="%" digits={1} area />
        <ChartPanel title="Average speed" note="Weighted by traffic volume, km/h" query={history} select={timePoints} series={SPEED} unit="km/h" digits={1} />
      </div>
      <Drawer open={Boolean(selected)} onOpenChange={() => setSelected(null)} title="Details">{selected && <ObjectDetails {...selected} />}</Drawer>
    </>
  );
}

const LIMIT = 12;
function Network({ onOpen }) {
  const [kind, setKind] = useState('roads');
  const [q, setQ] = useState('');
  const [district, setDistrict] = useState('');
  const [page, setPage] = useState(1);
  const roads = useGet('/traffic/roads', null, { refetchInterval: 20e3 });
  const intersections = useGet('/traffic/intersections', null, { refetchInterval: 20e3 });
  const query = kind === 'roads' ? roads : intersections;
  const rows = useMemo(() => (query.data ?? []).filter((r) => (!q || r.name.toLowerCase().includes(q.toLowerCase()) || r.code.toLowerCase().includes(q.toLowerCase())) && (!district || r.district === district || kind !== 'roads')).sort((a, b) => b.congestion - a.congestion || b.volume - a.volume), [query.data, q, district, kind]);
  const change = (set) => (v) => { set(v); setPage(1); };
  const level = { key: 'congestion', label: 'Congestion', render: (r) => <span className="flex items-center gap-2 whitespace-nowrap"><span className="size-2.5 rounded-xs" style={{ background: congestionColor(r.congestion) }} aria-hidden />{r.congestion < 0 ? 'Closed' : `${pct(r.congestion)}, ${congestionLevel(r.congestion).toLowerCase()}`}</span> };
  const columns = kind === 'roads' ? [
    { key: 'name', label: 'Road' }, { key: 'code', label: 'Code', className: 'text-muted' }, { key: 'district', label: 'District', render: (r) => districtName(r.district) }, { key: 'status', label: 'Status', render: (r) => <StatusBadge status={r.status} /> }, level,
    { key: 'speed', label: 'Speed (km/h)', align: 'right', render: (r) => num(r.speed) }, { key: 'volume', label: 'Flow (veh/h)', align: 'right', render: (r) => num(r.volume) }, { key: 'los', label: 'Service level', align: 'right' },
  ] : [
    { key: 'name', label: 'Intersection' }, { key: 'code', label: 'Code', className: 'text-muted' }, { key: 'status', label: 'Status', render: (r) => <StatusBadge status={r.status} /> }, { key: 'signalized', label: 'Control', render: (r) => (r.signalized ? <Badge>{`Signals, ${r.cycleSeconds} s`}</Badge> : <Badge>Priority</Badge>) }, level,
    { key: 'delay', label: 'Delay (s)', align: 'right', render: (r) => num(r.delay) }, { key: 'volume', label: 'Volume (veh/h)', align: 'right', render: (r) => num(r.volume) }, { key: 'los', label: 'Service level', align: 'right' },
  ];
  return (
    <Panel className="mt-4" title="Network status" actions={(
      <><Segmented label="Show" value={kind} onChange={change(setKind)} options={[{ value: 'roads', label: 'Roads' }, { value: 'intersections', label: 'Intersections' }]} size="sm" /><SearchInput label="Search the network" className="w-52" value={q} onChange={(e) => change(setQ)(e.target.value)} />{kind === 'roads' && <Select aria-label="District" className="w-44" placeholder="All districts" options={DISTRICT_OPTIONS} value={district} onChange={change(setDistrict)} />}</>
    )}>
      <Loaded query={query}>
        {() => (rows.length ? <><DataTable caption="Network status, most congested first" columns={columns} rows={rows.slice((page - 1) * LIMIT, page * LIMIT)} rowKey={(r) => r.code} onOpen={(r) => onOpen({ kind: kind === 'roads' ? 'road' : 'intersection', code: r.code })} /><Pager meta={{ page, limit: LIMIT, total: rows.length, pages: Math.ceil(rows.length / LIMIT) }} onPage={setPage} /></> : <Empty title="Nothing matches these filters" />)}
      </Loaded>
    </Panel>
  );
}
