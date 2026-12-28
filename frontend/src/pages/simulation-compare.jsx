import { ArrowLeft } from 'lucide-react';
import { useMemo } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ChartPanel } from '@/components/charts/chart.jsx';
import { PageHeader, Panel } from '@/components/panel.jsx';
import { Button } from '@/components/ui/button.jsx';
import { Empty, Loaded } from '@/components/ui/states.jsx';
import { DataTable } from '@/components/ui/table.jsx';
import { Change, figure } from '@/features/simulations/outcome.jsx';
import { describe } from '@/features/simulations/params.jsx';
import { useRoadOptions } from '@/features/simulations/scenario-form.jsx';
import { useGet } from '@/lib/query.js';

export default function Compare() {
  const [params] = useSearchParams();
  const ids = params.get('ids') ?? '';
  const query = useGet(ids.includes(',') ? '/simulations/compare' : null, { ids });
  const types = useGet('/simulations/types', null, { staleTime: Infinity });
  return (
    <>
      <Link to="/app/simulations" className="mb-2 inline-flex items-center gap-1.5 text-sm font-medium text-muted hover:text-text"><ArrowLeft className="size-4" aria-hidden />All simulations</Link>
      <PageHeader title="Compare simulations" description="Each scenario is measured against its own baseline, which is the same period without changes." />
      {ids.includes(',') ? <Loaded query={query}>{(runs) => types.data ? <Comparison runs={runs} type={types.data.find((t) => t.type === runs[0].type)} /> : null}</Loaded> : <Panel><Empty title="Choose the runs to compare" action={<Button asChild><Link to="/app/simulations">Open the list</Link></Button>}>Tick two to four finished runs of one type in the list.</Empty></Panel>}
    </>
  );
}

function Comparison({ runs, type }) {
  const roads = useRoadOptions();
  const chart = runs[0].chart;
  // The first chart of each engine is its main time series; overlay the scenario line of every run.
  const overlay = useMemo(() => {
    if (!chart) return null;
    const own = chart.series.find((s) => s.key === 'scenario') ?? chart.series.at(-1);
    const rows = new Map();
    for (const r of runs) for (const p of r.chart?.points ?? []) rows.set(p.x, { ...rows.get(p.x), x: p.x, [r.code]: p[own.key] });
    return [...rows.values()].sort((a, b) => a.x - b.x);
  }, [runs, chart]);
  const head = (r) => <Link to={`/app/simulations/${r.code}`} className="font-medium text-text hover:text-primary">{r.name}</Link>;
  const different = type.params.filter((p) => new Set(runs.map((r) => JSON.stringify(r.params[p.key]))).size > 1);
  const input = (rows) => <DataTable caption="Inputs" rows={rows} rowKey={(p) => p.key} columns={[{ key: 'label', label: 'Input' }, ...runs.map((r) => ({ key: r.code, label: head(r), render: (p) => describe(p, r.params[p.key], roads) }))]} />;
  return (
    <div className="grid gap-4">
      <Panel title="Results" note={type.label}>
        <DataTable caption="Results side by side" rows={runs[0].summary} rowKey={(s) => s.key} columns={[
          { key: 'label', label: 'Indicator', render: (s) => <span className="font-medium whitespace-nowrap">{s.label}{s.unit && <span className="font-normal text-muted">, {s.unit}</span>}</span> },
          ...runs.map((r) => ({ key: r.code, label: head(r), render: (s) => { const own = r.summary.find((x) => x.key === s.key); return own ? <span className="flex items-center gap-3 whitespace-nowrap"><span className="min-w-14 font-medium">{figure(own.scenario)}</span><Change row={own} /></span> : 'n/a'; } })),
        ]} />
      </Panel>
      {overlay && <ChartPanel title={chart.title} query={{ data: overlay }} series={runs.map((r) => ({ key: r.code, label: r.name }))} unit={chart.unit} digits={1} time={false} xLabel={chart.xLabel} height={280} />}
      <Panel title="What was different" note={different.length ? undefined : 'These runs used the same inputs.'}>{different.length > 0 && input(different)}</Panel>
    </div>
  );
}
