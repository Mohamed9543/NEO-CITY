import { Archive, Orbit, Plus } from 'lucide-react';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ObjectDetails, PATHS } from '@/components/city/object-details.jsx';
import { PageHeader, Panel } from '@/components/panel.jsx';
import { StatusBadge } from '@/components/ui/badge.jsx';
import { Button } from '@/components/ui/button.jsx';
import { Tabs } from '@/components/ui/controls.jsx';
import { SearchInput, Select } from '@/components/ui/field.jsx';
import { Confirm, Drawer } from '@/components/ui/overlay.jsx';
import { Empty, Loaded } from '@/components/ui/states.jsx';
import { DataTable, Pager } from '@/components/ui/table.jsx';
import { CreateDialog } from '@/features/infrastructure/create.jsx';
import { EditForm } from '@/features/infrastructure/edit.jsx';
import { REFRESH, STATUSES } from '@/features/infrastructure/fields.js';
import { api } from '@/lib/api.js';
import { DISTRICT_OPTIONS, districtName, SENSOR_LABELS } from '@/lib/domain.js';
import { label, num, pct } from '@/lib/format.js';
import { useGet, useSend } from '@/lib/query.js';
import { useCan } from '@/stores/auth.js';

const right = { align: 'right' };
const buildingColumns = [
  { key: 'type', label: 'Use', render: (b) => label(b.type) }, { key: 'floors', label: 'Floors', ...right, render: (b) => num(b.floors) }, { key: 'grossArea', label: 'Floor area (m²)', ...right, render: (b) => num(b.grossArea) }, { key: 'efficiency', label: 'Efficiency', ...right, render: (b) => pct(b.efficiency) }, { key: 'solarKw', label: 'Solar (kW)', ...right, render: (b) => (b.solarKw ? num(b.solarKw) : 'None') },
];
const roadColumns = [
  { key: 'kind', label: 'Class', render: (r) => ({ ring: 'Ring road', arterial: 'Arterial' })[r.kind] ?? 'Local' }, { key: 'length', label: 'Length (m)', ...right, render: (r) => num(r.length) }, { key: 'lanes', label: 'Lanes each way', ...right }, { key: 'speedLimit', label: 'Limit (km/h)', ...right },
];
// Each view is one record type with a fixed filter.
const VIEWS = {
  building: { kind: 'building', label: 'Buildings', columns: buildingColumns, filter: { key: 'type', label: 'Use', options: ['office', 'residential', 'retail', 'industrial', 'civic', 'hospital', 'school', 'transport', 'hotel'].map((value) => ({ value, label: label(value) })) } },
  facility: { kind: 'building', label: 'Public facilities', params: { facility: 'true' }, columns: buildingColumns },
  solar: { kind: 'building', label: 'Solar', params: { solar: 'true', sort: '-solarKw' }, columns: buildingColumns },
  road: { kind: 'road', label: 'Roads', columns: roadColumns, filter: { key: 'kind', label: 'Class', options: [{ value: 'ring', label: 'Ring road' }, { value: 'arterial', label: 'Arterial' }, { value: 'local', label: 'Local' }] } },
  bridge: { kind: 'road', label: 'Bridges', params: { bridge: 'true' }, columns: roadColumns },
  intersection: { kind: 'intersection', label: 'Intersections', columns: [{ key: 'signalized', label: 'Control', render: (n) => (n.signalized ? 'Signals' : 'Priority') }, { key: 'cycleSeconds', label: 'Cycle (s)', ...right, render: (n) => (n.signalized ? n.cycleSeconds : 'n/a') }, { key: 'degree', label: 'Approaches', ...right }] },
  sensor: { kind: 'sensor', label: 'Sensors', columns: [{ key: 'type', label: 'Measures', render: (s) => SENSOR_LABELS[s.type] }, { key: 'live', label: 'Reading', ...right, render: (s) => (s.live?.value === null || !s.live ? 'No signal' : `${num(s.live.value, 1)} ${s.live.unit}`) }], filter: { key: 'type', label: 'Type', options: Object.entries(SENSOR_LABELS).map(([value, l]) => ({ value, label: l })) } },
  streetlight: { kind: 'asset', label: 'Streetlights', params: { type: 'streetlight' }, columns: [{ key: 'road', label: 'Road' }, { key: 'quantity', label: 'Lamps', ...right, render: (a) => num(a.quantity) }] },
  park: { kind: 'asset', label: 'Parks', params: { type: 'park' }, columns: [{ key: 'quantity', label: 'Green area (m²)', ...right, render: (a) => num(a.quantity) }] },
};
const TABS = Object.entries(VIEWS).map(([value, v]) => ({ value, label: v.label }));

export default function Infrastructure() {
  const [params, setParams] = useSearchParams();
  const view = VIEWS[params.get('type')] ? params.get('type') : 'building';
  const editing = params.get('edit');
  const { kind } = VIEWS[view];
  const [creating, setCreating] = useState(false);
  const canWrite = useCan('infrastructure:write');
  const go = (next) => setParams(Object.fromEntries(Object.entries({ type: view, ...next }).filter(([, v]) => v)), { replace: true });
  const canCreate = canWrite && ['building', 'road', 'sensor'].includes(kind);
  return (
    <>
      <PageHeader title="Infrastructure" description="The records behind the city. A change here updates the 3D city, the maps and the model for everyone at once." actions={canCreate && <Button variant="primary" onClick={() => setCreating(true)}><Plus aria-hidden />Add a {kind}</Button>} />
      <Tabs label="Record type" value={view} onChange={(type) => go({ type, edit: null })} tabs={TABS}><Records key={view} view={VIEWS[view]} selected={editing} onOpen={(r) => go({ edit: r.code })} /></Tabs>
      <Drawer open={Boolean(editing)} onOpenChange={() => go({ edit: null })} title={canWrite ? 'Details and editing' : 'Details'}>{editing && <Record key={editing} kind={kind} code={editing} onArchived={() => go({ edit: null })} />}</Drawer>
      {creating && <CreateDialog kind={kind} onClose={() => setCreating(false)} onCreated={(r) => { setCreating(false); go({ edit: r.code }); }} />}
    </>
  );
}

function Records({ view, selected, onOpen }) {
  const [filters, setFilters] = useState({ q: '', district: '', status: '', own: '' });
  const [page, setPage] = useState(1);
  const set = (key) => (v) => { setFilters((f) => ({ ...f, [key]: v })); setPage(1); };
  const query = useGet(PATHS[view.kind], { ...view.params, q: filters.q, district: filters.district, status: filters.status, ...(view.filter && { [view.filter.key]: filters.own }), page, limit: 15 }, { withMeta: true });
  const columns = [{ key: 'name', label: 'Name' }, { key: 'code', label: 'Code', className: 'text-muted' }, { key: 'district', label: 'District', render: (r) => <span className="whitespace-nowrap">{districtName(r.district)}</span> }, { key: 'status', label: 'Status', render: (r) => <StatusBadge status={r.status} /> }, ...view.columns];
  return (
    <Panel>
      <div className="grid gap-2 border-b p-3 sm:grid-cols-2 lg:grid-cols-4">
        <SearchInput label={`Search ${view.label.toLowerCase()}`} value={filters.q} onChange={(e) => set('q')(e.target.value)} />
        <Select aria-label="District" placeholder="All districts" options={DISTRICT_OPTIONS} value={filters.district} onChange={set('district')} />
        <Select aria-label="Status" placeholder="Any status" options={[...STATUSES[view.kind], 'archived'].map((v) => ({ value: v, label: label(v) }))} value={filters.status} onChange={set('status')} />
        {view.filter && <Select aria-label={view.filter.label} placeholder={`${view.filter.label}: all`} options={view.filter.options} value={filters.own} onChange={set('own')} />}
      </div>
      <Loaded query={query} isEmpty={(d) => !d.data.length} empty={<Empty title="Nothing matches these filters">Change or clear them to see more.</Empty>}>
        {({ data, meta }) => <><DataTable caption={view.label} columns={columns} rows={data} rowKey={(r) => r.code} selected={selected} onOpen={onOpen} /><Pager meta={meta} onPage={setPage} /></>}
      </Loaded>
    </Panel>
  );
}

function Record({ kind, code, onArchived }) {
  const canWrite = useCan('infrastructure:write');
  const canArchive = useCan('infrastructure:archive');
  const archive = useSend(() => api.delete(`${PATHS[kind]}/${code}`), { refresh: REFRESH, success: `${code} is archived`, onSuccess: onArchived });
  return (
    <ObjectDetails kind={kind} code={code} actions={(item) => (
      <div className="grid gap-5">
        {kind !== 'asset' && item.status !== 'archived' && <Button asChild size="sm" className="justify-self-start"><Link to={`/app/city?open=${kind}:${code}`}><Orbit aria-hidden />Show in the 3D city</Link></Button>}
        {item.status === 'archived' ? <p className="text-muted">This record is archived. It is kept for history and no longer part of the city.</p> : canWrite && <EditForm key={item.updatedAt} kind={kind} item={item} />}
        {canArchive && item.status !== 'archived' && <div className="border-t pt-4"><Confirm title={`Archive ${item.name}?`} body="It disappears from the 3D city and the model. The record is kept, but it cannot be brought back from here." action="Archive" onConfirm={() => archive.mutateAsync()} trigger={(open) => <Button variant="danger" size="sm" onClick={open}><Archive aria-hidden />Archive</Button>} /></div>}
      </div>
    )} />
  );
}
