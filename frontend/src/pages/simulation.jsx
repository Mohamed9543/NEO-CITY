import { ArrowLeft, FileText, Pause, Play, RotateCcw, SkipBack, Square } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ChartPanel } from '@/components/charts/chart.jsx';
import { CongestionLegend, RampLegend } from '@/components/city/city-map.jsx';
import { Facts, PageHeader, Panel } from '@/components/panel.jsx';
import { Badge, StatusBadge } from '@/components/ui/badge.jsx';
import { Button, IconButton } from '@/components/ui/button.jsx';
import { Slider } from '@/components/ui/controls.jsx';
import { Select } from '@/components/ui/field.jsx';
import { Confirm } from '@/components/ui/overlay.jsx';
import { Empty, ErrorState, Skeleton } from '@/components/ui/states.jsx';
import { useGeometry } from '@/features/city3d/hooks/use-city.js';
import { CityView } from '@/features/city3d/index.jsx';
import { Outcome } from '@/features/simulations/outcome.jsx';
import { describe } from '@/features/simulations/params.jsx';
import { useRoadOptions } from '@/features/simulations/scenario-form.jsx';
import { fieldHigh, sceneOf } from '@/features/simulations/scene.js';
import { useRun } from '@/features/simulations/use-run.js';
import { api } from '@/lib/api.js';
import { districtName } from '@/lib/domain.js';
import { dateTime, num, pct } from '@/lib/format.js';
import { useGet, useSend } from '@/lib/query.js';
import { useAuth, useCan } from '@/stores/auth.js';

const ACTIVE = ['queued', 'running', 'paused'];
const SPEEDS = [2, 4, 8, 16, 32].map((v) => ({ value: String(v), label: `${v} steps/s` }));
const HOME = { azimuth: 0.4, polar: 0.92, distance: 1120 };
const CAMERA = { view: 'orbit', nonce: 0 };

export default function SimulationPage() {
  const { id } = useParams();
  const run = useRun(id);
  const geometry = useGeometry();
  const types = useGet('/simulations/types', null, { staleTime: Infinity });
  const error = [run, geometry, types].find((q) => q.isError && !q.data);
  if (error) return error.error.status === 404 ? <Empty title="There is no simulation with this code" className="pt-24" action={<Button asChild><Link to="/app/simulations">All simulations</Link></Button>} /> : <ErrorState error={error.error} onRetry={error.refetch} className="pt-24" />;
  if (!run.data || !geometry.data || !types.data) return <div role="status" aria-label="Loading the simulation" className="grid gap-4"><Skeleton className="h-14" /><Skeleton className="h-120" /></div>;
  return <Workspace key={id} {...run.data} city={geometry.data} type={types.data.find((t) => t.type === run.data.simulation.type)} />;
}

// Which frame is shown: the newest one while the engine works, then whatever the viewer plays or drags to.
function usePlayback(count, active, speed) {
  const [index, setIndex] = useState(null); // null follows the newest frame
  const [playing, setPlaying] = useState(false);
  const last = Math.max(0, count - 1);
  const shown = index === null ? last : Math.min(index, last);
  useEffect(() => {
    if (!playing || active) return undefined;
    const timer = setInterval(() => setIndex((i) => Math.min((i ?? -1) + 1, last)), 1000 / speed);
    return () => clearInterval(timer);
  }, [playing, active, speed, last]);
  useEffect(() => { if (playing && !active && shown >= last) setPlaying(false); }, [playing, active, shown, last]);
  return {
    shown, playing, seek: (i) => { setPlaying(false); setIndex(i); }, follow: () => setIndex(null),
    toggle: () => { if (!playing && shown >= last) setIndex(0); setPlaying(!playing); },
  };
}

function Workspace({ simulation: s, frames, result, city, type }) {
  const navigate = useNavigate();
  const prefs = useAuth((x) => x.user.preferences);
  const me = useAuth((x) => x.user);
  const owner = useCan('simulations:run') && (s.createdBy === me.id || me.permissions.includes('admin:users'));
  const canReport = useCan('reports:create');
  const roads = useRoadOptions();
  const active = ACTIVE.includes(s.status);
  const [speed, setSpeed] = useState(String(s.speed > 0 ? s.speed : 8));
  const { shown, playing, seek, toggle, follow } = usePlayback(frames.length, active, Number(speed));
  const refresh = { refresh: ['/simulations'] };
  const command = useSend((name) => api.post(`/simulations/${s.id}/${name}`, name === 'start' ? { speed: Number(speed) } : undefined), { ...refresh, onSuccess: (_, name) => { if (name === 'start') follow(); } });
  const pace = useSend((value) => api.post(`/simulations/${s.id}/speed`, { speed: Number(value) }), refresh);
  const report = useSend(() => api.post('/reports', { type: 'simulation', simulation: s.id }), { refresh: ['/reports'], onSuccess: (r) => navigate(`/app/reports?report=${r.code}`) });

  const high = useMemo(() => (s.type === 'pollution' && frames.length ? fieldHigh(frames) : undefined), [s.type, frames]);
  const { legend, high: top, ...scene } = useMemo(() => sceneOf(city, s.type, frames, shown, high), [city, s.type, frames, shown, high]);
  const frame = frames[shown];
  const steps = result ? frames.length : active && s.progress > 0 ? Math.round(frames.length / s.progress) : frames.length;

  return (
    <>
      <Link to="/app/simulations" className="mb-2 inline-flex items-center gap-1.5 text-sm font-medium text-muted hover:text-text"><ArrowLeft className="size-4" aria-hidden />All simulations</Link>
      <PageHeader
        title={s.name}
        description={<span className="flex flex-wrap items-center gap-x-4 gap-y-1"><StatusBadge status={s.status} /><span>{type.label}</span><span className="num">{s.code}</span><span>{s.createdByName}, {dateTime(s.createdAt)}</span></span>}
        actions={(
          <>
            {s.status === 'completed' && canReport && <Button busy={report.isPending} onClick={() => report.mutate()}><FileText aria-hidden />Create report</Button>}
            {owner && !active && frames.length > 0 && <Confirm title="Discard the results?" body="The scenario goes back to a draft with the same inputs. Its results are removed." action="Discard results" onConfirm={() => command.mutateAsync('reset')} trigger={(open) => <Button onClick={open}><RotateCcw aria-hidden />Reset</Button>} />}
            {owner && !active && <Button variant="primary" busy={command.isPending && command.variables === 'start'} onClick={() => command.mutate('start')}><Play aria-hidden />{s.status === 'draft' ? 'Start' : 'Run again'}</Button>}
          </>
        )}
      />
      {s.status === 'failed' && <p role="alert" className="mb-4 rounded-md border border-danger/50 bg-danger/10 px-4 py-2.5">{s.error}</p>}
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_21rem]">
        <section aria-label="Results in the city" className="flex min-w-0 flex-col overflow-hidden rounded-lg border bg-panel">
          <div className="relative min-h-96 flex-1 sm:min-h-128">
            <CityView className="absolute inset-0" city={city} {...scene} analysis hour={frame?.hour ?? s.params.hour ?? 12} dayOfYear={170} home={HOME} camera={CAMERA} quality={prefs.graphics} reducedMotion={prefs.reducedMotion} labels />
            {legend && <div className="absolute bottom-3 left-3 w-60 rounded-md border border-line-strong bg-panel/95 px-3 py-2"><Key kind={legend} high={top} /></div>}
            {!frames.length && <p role="status" className="absolute inset-x-0 top-4 mx-auto w-fit max-w-[90%] rounded-md border border-line-strong bg-panel px-4 py-2">{active ? 'The engine is preparing the network.' : owner ? 'This scenario has not run yet. Press Start to calculate it.' : 'This scenario has no results.'}</p>}
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-t px-3 py-2">
            {active ? owner && (
              <>
                {s.status === 'paused' ? <IconButton label="Resume" icon={Play} variant="primary" disabled={command.isPending} onClick={() => command.mutate('resume')} /> : <IconButton label="Pause" icon={Pause} variant="primary" disabled={command.isPending} onClick={() => command.mutate('pause')} />}
                <IconButton label="Stop" icon={Square} disabled={command.isPending} onClick={() => command.mutate('stop')} />
              </>
            ) : (
              <><IconButton label={playing ? 'Pause playback' : 'Play results'} icon={playing ? Pause : Play} variant="primary" disabled={frames.length < 2} onClick={toggle} /><IconButton label="Back to the start" icon={SkipBack} disabled={!frames.length} onClick={() => seek(0)} /></>
            )}
            <div className="min-w-40 flex-1">
              {active
                ? <div role="progressbar" aria-label="Progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(s.progress * 100)} className="h-1 overflow-hidden rounded-full bg-line-strong"><div className="h-full bg-primary transition-[width] duration-300" style={{ width: pct(s.progress) }} /></div>
                : <Slider label="Step" min={0} max={Math.max(1, frames.length - 1)} value={shown} disabled={frames.length < 2} onChange={seek} format={(i) => frames[i]?.label ?? ''} />}
            </div>
            <p className="num min-w-24 text-right font-medium" aria-live="off">{frame?.label ?? 'No results'}<span className="ml-2 text-sm font-normal text-muted">{frames.length ? `${shown + 1} of ${steps}` : ''}</span></p>
            {(!active || owner) && <Select aria-label={active ? 'Engine speed' : 'Playback speed'} className="w-32" options={SPEEDS} value={SPEEDS.some((o) => o.value === speed) ? speed : '8'} onChange={(v) => { setSpeed(v); if (active) pace.mutate(v); }} />}
          </div>
        </section>
        <div className="grid min-w-0 content-start gap-4 md:grid-cols-2 xl:grid-cols-1">
          <Panel title="At this step" note={frame?.label}>
            <dl className="grid gap-3 px-4 py-3">{frame ? Object.entries(frame.kpi).map(([k, v]) => <div key={k} className="flex items-baseline justify-between gap-4"><dt className="text-muted">{k}</dt><dd className="num text-xl font-semibold">{v}</dd></div>) : <p className="text-muted">Values appear as the engine works.</p>}</dl>
          </Panel>
          <Panel title="Inputs" bodyClassName="p-4"><Facts items={[...type.params.map((p) => [p.label, describe(p, s.params[p.key], roads)]), ['Random seed', s.randomSeed], ['Engine version', s.engineVersion]]} /></Panel>
        </div>
      </div>
      {result && (
        <>
          <Panel title="Result" note="Scenario against the same period without changes" className="mt-4"><Outcome rows={result.summary} /></Panel>
          <div className="mt-4 grid gap-4 lg:grid-cols-2 lg:[&>:last-child:nth-child(odd)]:col-span-2">
            {result.charts.map((c) => <ChartPanel key={c.key} title={c.title} query={{ data: c }} select={points} series={styled(c.series)} unit={c.unit} digits={1} time={false} xLabel={c.xLabel} marker={c.points.length === frames.length ? c.points[shown]?.x : undefined} />)}
            <Highlights {...result.highlights} />
          </div>
          <Panel title="How far to trust this" className="mt-4">
            <div className="grid gap-6 p-4 md:grid-cols-2">
              <Notes title="Assumptions" items={result.assumptions} /><Notes title="Limitations" items={result.limitations} />
            </div>
            <p className="num border-t px-4 py-3 text-sm break-all text-muted">Input hash {s.inputHash?.slice(0, 16)}, result hash {s.resultHash?.slice(0, 16)}. The same inputs, seed and engine version always give the same result.</p>
          </Panel>
        </>
      )}
    </>
  );
}
const points = (c) => c.points;
// The baseline is always the dashed grey line, so the coloured line is the scenario on every chart.
export const styled = (series) => series.map((x, i) => (x.key === 'baseline' ? { ...x, dashed: true, color: 'var(--color-muted)' } : { ...x, color: `var(--color-series-${(series.some((y, j) => y.key === 'baseline' && j < i) ? i - 1 : i) + 1})` }));
const Notes = ({ title, items }) => <div><h3 className="mb-2 font-medium">{title}</h3><ul className="grid list-disc gap-1.5 pl-4 text-muted">{items.map((x) => <li key={x}>{x}</li>)}</ul></div>;

function Highlights({ title, unit, items }) {
  const names = useRoadOptions();
  if (!items?.length) return null;
  const rows = items.map((x) => { const road = names.find((r) => r.value === x.code)?.label; return { name: road ?? districtName(x.code), value: x.value }; });
  return <ChartPanel title={title} kind="bars" query={{ data: rows }} series={[{ key: 'value', label: 'Value' }]} unit={unit} digits={1} />;
}

function Key({ kind, high }) {
  if (kind === 'congestion') return <CongestionLegend />;
  if (kind === 'density') return <RampLegend ramp="congestion" title="People on the street, per m²" low="0" high={`${high} and above`} />;
  if (kind === 'energy') return <RampLegend ramp="energy" title="Demand per floor area, W/m²" low="0" high={`${num(high)} and above`} />;
  if (kind === 'pollution') return <RampLegend ramp="pollution" title="PM2.5 at street level, µg/m³" low="0" high={num(high)} />;
  return <><RampLegend ramp="water" title="Floors added to a building" low="1" high={`${high} and above`} /><Badge className="mt-1">Unchanged buildings stay grey</Badge></>;
}
