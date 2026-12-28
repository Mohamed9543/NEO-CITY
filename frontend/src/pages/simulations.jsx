import { FlaskConical, GitCompareArrows } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { PageHeader, Panel } from '@/components/panel.jsx';
import { StatusBadge } from '@/components/ui/badge.jsx';
import { Button } from '@/components/ui/button.jsx';
import { SearchInput, Select } from '@/components/ui/field.jsx';
import { Empty, Loaded, SkeletonRows } from '@/components/ui/states.jsx';
import { DataTable, Pager } from '@/components/ui/table.jsx';
import { changeOf, mainResult } from '@/features/simulations/outcome.jsx';
import { ScenarioForm } from '@/features/simulations/scenario-form.jsx';
import { cn } from '@/lib/cn.js';
import { ago, label, pct } from '@/lib/format.js';
import { useGet } from '@/lib/query.js';
import { useCan } from '@/stores/auth.js';

// Starting points. Everything stays adjustable in the form.
const PRESETS = {
  traffic: [{ name: 'Morning peak with 20% more traffic', params: { trafficChange: 20, hour: 8 } }, { name: 'Neo Bridge closed', params: { closedRoads: ['RD-105'], hour: 8 } }, { name: 'Evening incident on Neo Bridge', params: { incidentRoad: 'RD-105', incidentSeverity: 80, hour: 17 } }],
  energy: [{ name: 'Solar on 80% of roofs, summer', params: { solarAdoption: 80, season: 'summer' } }, { name: 'Buildings 25% more efficient, winter', params: { efficiencyGain: 25, solarAdoption: 0, season: 'winter' } }, { name: 'Wind farm doubled', params: { windCapacity: 90, solarAdoption: 0 } }],
  pollution: [{ name: 'Electric vehicles at 60%', params: { evShare: 60 } }, { name: 'Still winter morning', params: { windSpeed: 1, mixingHeight: 200 } }, { name: 'Industry 30% lower, more trees', params: { industryChange: -30, greenIncrease: 40 } }],
  urban_growth: [{ name: 'Compact growth', params: { policy: 'compact' } }, { name: 'Dispersed growth', params: { policy: 'dispersed' } }, { name: 'Fast growth, green space protected', params: { annualGrowth: 4, greenProtection: 100 } }],
  evacuation: [{ name: 'Downtown, office hours', params: { district: 'DT', hour: 14 } }, { name: 'Downtown with Neo Bridge closed', params: { district: 'DT', hour: 14, closedRoads: ['RD-105'] } }, { name: 'Residential area at night', params: { district: 'RS', hour: 2, responseDelay: 12 } }],
};
const ACTIVE = ['queued', 'running', 'paused'];

export default function Simulations() {
  const canRun = useCan('simulations:run');
  return (
    <>
      <PageHeader title="Simulation center" description="Five engines calculate what a change would do to the city. Every run stores its inputs, seed and version, so it can be repeated exactly." />
      {canRun && <NewScenario />}
      <Runs className={canRun ? 'mt-4' : undefined} />
    </>
  );
}

function NewScenario() {
  const types = useGet('/simulations/types', null, { staleTime: Infinity });
  const [type, setType] = useState('traffic');
  const [preset, setPreset] = useState(null);
  return (
    <Panel title="New scenario">
      <Loaded query={types} skeleton={<SkeletonRows rows={8} />}>
        {(list) => {
          const current = list.find((t) => t.type === type);
          return (
            <div className="grid lg:grid-cols-[17rem_minmax(0,1fr)]">
              <div role="radiogroup" aria-label="Simulation type" className="flex overflow-x-auto border-b p-2 lg:grid lg:content-start lg:border-r lg:border-b-0">
                {list.map((t) => (
                  <button key={t.type} type="button" role="radio" aria-checked={t.type === type} onClick={() => { setType(t.type); setPreset(null); }} className="shrink-0 rounded-md px-3 py-2 text-left text-muted transition-colors hover:bg-surface hover:text-text aria-checked:bg-raised aria-checked:text-text lg:w-full">
                    <span className="block font-medium whitespace-nowrap">{t.label}</span>
                    <span className="hidden text-sm text-muted lg:block">{t.description}</span>
                  </button>
                ))}
              </div>
              <div className="min-w-0 p-4">
                <div className="mb-5 grid gap-2">
                  <p className="text-sm text-muted">Start from an example, or set everything yourself. Method: {current.method.charAt(0).toLowerCase() + current.method.slice(1)}.</p>
                  <div className="flex flex-wrap gap-2">{PRESETS[type].map((p) => <button key={p.name} type="button" aria-pressed={preset?.name === p.name} onClick={() => setPreset(preset?.name === p.name ? null : p)} className="h-8 rounded-md border border-line-strong px-3 text-sm font-medium transition-colors hover:border-muted aria-pressed:border-primary aria-pressed:bg-primary/10 pointer-coarse:h-11">{p.name}</button>)}</div>
                </div>
                <ScenarioForm type={type} preset={preset?.params} name={preset?.name} columns />
              </div>
            </div>
          );
        }}
      </Loaded>
    </Panel>
  );
}

function Runs({ className }) {
  const navigate = useNavigate();
  const [filters, setFilters] = useState({ q: '', type: '', status: '', mine: '' });
  const [page, setPage] = useState(1);
  const [chosen, setChosen] = useState([]); // [{ code, type }]
  const canRun = useCan('simulations:run');
  const types = useGet('/simulations/types', null, { staleTime: Infinity });
  const query = useGet('/simulations', { ...filters, page, limit: 10 }, { withMeta: true, refetchInterval: ({ state }) => (state.data?.data.some((s) => ACTIVE.includes(s.status)) ? 2500 : 30e3) });
  const set = (key) => (v) => { setFilters((f) => ({ ...f, [key]: v })); setPage(1); };
  const typeLabel = (t) => types.data?.find((x) => x.type === t)?.label ?? label(t);
  const toggle = (s) => setChosen((c) => (c.some((x) => x.code === s.code) ? c.filter((x) => x.code !== s.code) : [...c, { code: s.code, type: s.type }]));
  const blocked = (s) => s.status !== 'completed' || (chosen.length > 0 && chosen[0].type !== s.type) || (chosen.length >= 4 && !chosen.some((x) => x.code === s.code));
  const filtered = Object.values(filters).some(Boolean);

  const columns = [
    { key: 'name', label: 'Scenario' },
    { key: 'compare', label: 'Compare', render: (s) => <input type="checkbox" aria-label={`Compare ${s.name}`} className="size-4 accent-primary disabled:opacity-30" disabled={blocked(s)} checked={chosen.some((x) => x.code === s.code)} onClick={(e) => e.stopPropagation()} onChange={() => toggle(s)} /> },
    { key: 'type', label: 'Type', render: (s) => typeLabel(s.type) },
    { key: 'status', label: 'Status', render: (s) => (ACTIVE.includes(s.status) ? <span className="flex items-center gap-2"><StatusBadge status={s.status} /><span className="num text-sm text-muted">{pct(s.progress)}</span></span> : <StatusBadge status={s.status} />) },
    { key: 'result', label: 'Main result', render: (s) => { const r = mainResult(s.summary); const c = r && changeOf(r); return r ? <span className="whitespace-nowrap">{r.label}{c && <span className="text-muted">, {c.text.toLowerCase()}</span>}</span> : <span className="text-muted">Not yet</span>; } },
    { key: 'by', label: 'Created by', render: (s) => <span className="whitespace-nowrap text-muted">{s.createdByName}, {ago(s.createdAt)}</span> },
  ];
  return (
    <Panel title="Runs" className={className} actions={chosen.length < 2 ? <p className="text-sm text-muted">Tick two to four finished runs of one type to compare them.</p> : <><Button size="sm" variant="ghost" onClick={() => setChosen([])}>Clear</Button><Button asChild size="sm" variant="primary"><Link to={`/app/simulations/compare?ids=${chosen.map((c) => c.code).join(',')}`}><GitCompareArrows aria-hidden />Compare {chosen.length} runs</Link></Button></>}>
      <div className={cn('grid gap-2 border-b p-3 sm:grid-cols-2', canRun ? 'lg:grid-cols-4' : 'lg:grid-cols-3')}>
        <SearchInput label="Search runs" value={filters.q} onChange={(e) => set('q')(e.target.value)} />
        <Select aria-label="Type" placeholder="All types" options={(types.data ?? []).map((t) => ({ value: t.type, label: t.label }))} value={filters.type} onChange={set('type')} />
        <Select aria-label="Status" placeholder="Any status" options={['draft', ...ACTIVE, 'completed', 'stopped', 'failed'].map((v) => ({ value: v, label: label(v) }))} value={filters.status} onChange={set('status')} />
        {canRun && <Select aria-label="Creator" placeholder="Created by anyone" options={[{ value: 'true', label: 'Created by me' }]} value={filters.mine} onChange={set('mine')} />}
      </div>
      <Loaded query={query} isEmpty={(d) => !d.data.length} empty={<Empty icon={FlaskConical} title={filtered ? 'No runs match these filters' : 'No simulations yet'}>{filtered ? 'Change or clear the filters.' : 'Run a scenario above and it appears here.'}</Empty>}>
        {({ data, meta }) => <><DataTable caption="Simulation runs" columns={columns} rows={data} onOpen={(s) => navigate(`/app/simulations/${s.code}`)} /><Pager meta={meta} onPage={setPage} /></>}
      </Loaded>
    </Panel>
  );
}
