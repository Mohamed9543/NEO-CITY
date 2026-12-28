import { Check, MapPin, Siren, UserRound } from 'lucide-react';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Facts, PageHeader, Panel } from '@/components/panel.jsx';
import { ReadoutStrip } from '@/components/readout.jsx';
import { Badge } from '@/components/ui/badge.jsx';
import { Button } from '@/components/ui/button.jsx';
import { Segmented } from '@/components/ui/controls.jsx';
import { Field, SearchInput, Select, Textarea } from '@/components/ui/field.jsx';
import { Drawer } from '@/components/ui/overlay.jsx';
import { Empty, Loaded, SkeletonRows } from '@/components/ui/states.jsx';
import { DataTable, Pager } from '@/components/ui/table.jsx';
import { api } from '@/lib/api.js';
import { DISTRICT_OPTIONS, districtName, SEVERITY_TONE } from '@/lib/domain.js';
import { ago, dateTime, label, num } from '@/lib/format.js';
import { useGet, useSend } from '@/lib/query.js';
import { useCan } from '@/stores/auth.js';

const SEVERITIES = ['critical', 'high', 'medium', 'low', 'info'];
const CATEGORIES = ['traffic', 'energy', 'environment', 'sensor', 'infrastructure', 'security'];
const options = (list) => list.map((value) => ({ value, label: label(value) }));
const STATUSES = [{ value: 'active', label: 'Unresolved' }, { value: 'open', label: 'Open' }, { value: 'acknowledged', label: 'Acknowledged' }, { value: 'resolved', label: 'Resolved' }];
const TONE = { open: 'danger', acknowledged: 'warning', resolved: 'success' };
const Status = ({ value }) => <Badge tone={TONE[value]}>{label(value)}</Badge>;
const Severity = ({ value }) => <Badge tone={SEVERITY_TONE[value]}>{label(value)}</Badge>;

export default function Alerts() {
  const [params, setParams] = useSearchParams();
  const open = params.get('alert');
  const [filters, setFilters] = useState({ status: 'active', q: '', severity: '', category: '', district: '', mine: '' });
  const [page, setPage] = useState(1);
  const manage = useCan('alerts:manage');
  const summary = useGet('/alerts/summary');
  const query = useGet('/alerts', { ...filters, page, limit: 15 }, { withMeta: true });
  const set = (key) => (v) => { setFilters((f) => ({ ...f, [key]: v })); setPage(1); };
  const show = (code) => setParams(code ? { alert: code } : {}, { replace: true });
  const tones = { critical: 'danger', high: 'danger', medium: 'warning' };
  return (
    <>
      <PageHeader title="Alerts" description="Raised automatically when the city model crosses a threshold or a sensor stops reporting. An alert closes by itself when its cause is gone." actions={<Button asChild><Link to="/app/settings?tab=notifications">Notification preferences</Link></Button>} />
      <ReadoutStrip label="Unresolved alerts by severity" loading={!summary.data} items={SEVERITIES.map((s) => ({ label: label(s), value: num(summary.data?.[s]), note: summary.data?.[s] ? 'Unresolved' : 'None', tone: summary.data?.[s] ? tones[s] : undefined }))} />
      <Panel title="All alerts" className="mt-4" actions={<Segmented label="Status" value={filters.status} onChange={set('status')} options={STATUSES} size="sm" className="max-w-full overflow-x-auto" />}>
        <div className="grid gap-2 border-b p-3 sm:grid-cols-2 lg:grid-cols-5">
          <SearchInput label="Search alerts" value={filters.q} onChange={(e) => set('q')(e.target.value)} />
          <Select aria-label="Severity" placeholder="Any severity" options={options(SEVERITIES)} value={filters.severity} onChange={set('severity')} />
          <Select aria-label="Category" placeholder="All categories" options={options(CATEGORIES)} value={filters.category} onChange={set('category')} />
          <Select aria-label="District" placeholder="All districts" options={DISTRICT_OPTIONS} value={filters.district} onChange={set('district')} />
          {manage && <Select aria-label="Assignee" placeholder="Assigned to anyone" options={[{ value: 'true', label: 'Assigned to me' }]} value={filters.mine} onChange={set('mine')} />}
        </div>
        <Loaded query={query} isEmpty={(d) => !d.data.length} empty={<Empty icon={Siren} title="No alerts match">{filters.status === 'active' ? 'Nothing needs attention right now with these filters.' : 'Change or clear the filters.'}</Empty>}>
          {({ data, meta }) => (
            <><DataTable caption="Alerts" rows={data} selected={open} rowKey={(a) => a.code} onOpen={(a) => show(a.code)} columns={[
              { key: 'title', label: 'Alert' }, { key: 'severity', label: 'Severity', render: (a) => <Severity value={a.severity} /> }, { key: 'status', label: 'Status', render: (a) => <Status value={a.status} /> }, { key: 'category', label: 'Category', render: (a) => label(a.category) },
              { key: 'district', label: 'District', render: (a) => <span className="whitespace-nowrap">{districtName(a.district)}</span> }, { key: 'assignee', label: 'Assigned to', render: (a) => a.assignee?.name ?? <span className="text-muted">Nobody</span> }, { key: 'at', label: 'Raised', render: (a) => <span className="whitespace-nowrap text-muted">{ago(a.createdAt)}</span> },
            ]} /><Pager meta={meta} onPage={setPage} /></>
          )}
        </Loaded>
      </Panel>
      <Drawer open={Boolean(open)} onOpenChange={() => show(null)} title="Alert">{open && <Detail key={open} code={open} manage={manage} />}</Drawer>
    </>
  );
}

const PLACES = ['building', 'road', 'intersection', 'sensor', 'district'];
function Detail({ code, manage }) {
  const query = useGet(`/alerts/${code}`, null, { placeholderData: undefined });
  const people = useGet(manage ? '/alerts/assignees' : null);
  const [note, setNote] = useState('');
  const act = useSend(({ name, body }) => api.patch(`/alerts/${code}/${name}`, { ...body, note: note.trim() || undefined }), { refresh: ['/alerts', '/analytics/activity', '/cities'], success: (a) => `${a.title}: ${a.status}`, onSuccess: () => setNote('') });
  return (
    <Loaded query={query} skeleton={<SkeletonRows rows={8} />}>
      {(a) => (
        <div className="grid gap-5">
          <div>
            <h3 className="text-lg font-semibold text-balance">{a.title}</h3>
            <div className="mt-1.5 flex flex-wrap gap-4"><Severity value={a.severity} /><Status value={a.status} /></div>
            {a.message && <p className="mt-3">{a.message}</p>}
            {PLACES.includes(a.source?.kind) && <Button asChild size="sm" className="mt-3"><Link to={`/app/city?open=${a.source.kind}:${a.source.code}`}><MapPin aria-hidden />Show in the 3D city</Link></Button>}
          </div>
          <Facts items={[['Category', label(a.category)], ['District', districtName(a.district)], ['Raised', dateTime(a.createdAt)], ['Assigned to', a.assignee?.name ?? 'Nobody'], ['Code', a.code]]} />
          {manage && a.status !== 'resolved' && (
            <section className="grid gap-3 rounded-lg border p-4">
              <Field label="Assign to">{(p) => <Select {...p} placeholder="Nobody" options={(people.data ?? []).map((x) => ({ value: x.id, label: x.name }))} value={a.assignee?.id ?? ''} disabled={act.isPending || !people.data} onChange={(v) => act.mutate({ name: 'assign', body: { assignee: v || null } })} />}</Field>
              <Field label="Note" hint="Saved in the history with your next action.">{(p) => <Textarea {...p} rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />}</Field>
              <div className="flex flex-wrap gap-2">
                {a.status === 'open' && <Button disabled={act.isPending} onClick={() => act.mutate({ name: 'acknowledge' })}><UserRound aria-hidden />Acknowledge</Button>}
                <Button variant="primary" disabled={act.isPending} onClick={() => act.mutate({ name: 'resolve' })}><Check aria-hidden />Resolve</Button>
              </div>
            </section>
          )}
          <section>
            <h4 className="mb-2 border-b pb-1.5 font-medium">History</h4>
            <ol className="grid gap-3">{[...a.history].reverse().map((h, i) => <li key={i} className="grid grid-cols-[auto_1fr] gap-x-3"><span className="mt-2 size-1.5 rounded-full bg-muted" aria-hidden /><div><p><span className="font-medium">{label(h.action)}</span> by {h.by}</p>{h.note && <p className="break-words text-muted">{h.note}</p>}<p className="num text-sm text-muted">{dateTime(h.at)}</p></div></li>)}</ol>
          </section>
        </div>
      )}
    </Loaded>
  );
}
