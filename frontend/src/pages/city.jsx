import { Box, Building, Gauge, Grid2x2, Maximize, Minimize, Move3d, PanelLeftClose, PanelLeftOpen, RotateCcw, ScanLine, SlidersHorizontal, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ObjectDetails } from '@/components/city/object-details.jsx';
import { Button, IconButton } from '@/components/ui/button.jsx';
import { Segmented, Switch } from '@/components/ui/controls.jsx';
import { Select } from '@/components/ui/field.jsx';
import { Popover } from '@/components/ui/menu.jsx';
import { ErrorState } from '@/components/ui/states.jsx';
import { useGeometry, useCityState } from '@/features/city3d/hooks/use-city.js';
import { CityView } from '@/features/city3d/index.jsx';
import { districtField, energyPaint, roadPaint } from '@/features/city3d/layers/overlays.js';
import { dayOfYear } from '@/features/city3d/lighting/sun.js';
import { ANALYSIS, LAYERS, MODES, phaseOf, useCity3d } from '@/features/city3d/store.js';
import { FindObject } from '@/features/explorer/find.jsx';
import { Legend } from '@/features/explorer/legend.jsx';
import { TimeBar } from '@/features/explorer/time-bar.jsx';
import { cn } from '@/lib/cn.js';
import { DISTRICT_OPTIONS } from '@/lib/domain.js';
import { webglAvailable } from '@/features/city3d/performance/quality.js';
import { cityHour, cityOffset, compact, label, num } from '@/lib/format.js';
import { useAuth, useCan } from '@/stores/auth.js';

const VIEWS = [{ value: 'orbit', label: 'Orbit', icon: Move3d }, { value: 'isometric', label: 'Isometric', icon: Box }, { value: 'top', label: 'Top', icon: Grid2x2 }, { value: 'free', label: 'Street', icon: ScanLine }];
const QUALITIES = ['auto', 'low', 'medium', 'high', 'ultra'].map((value) => ({ value, label: label(value) }));
const FACILITY = '#3a78a8';

// The same calendar day at another hour of the city's clock, in half-hour steps like the model.
function momentAt(hour) {
  const shifted = new Date(Date.now() + cityOffset() * 60e3);
  shifted.setUTCHours(0, Math.floor(hour * 2) * 30, 0, 0);
  return new Date(shifted.getTime() - cityOffset() * 60e3);
}
function useNow() {
  const [now, setNow] = useState(() => cityHour());
  useEffect(() => { const t = setInterval(() => setNow(cityHour()), 20e3); return () => clearInterval(t); }, []);
  return now;
}

export default function CityPage() {
  const geometry = useGeometry();
  if (geometry.isError && !geometry.data) return <ErrorState error={geometry.error} onRetry={geometry.refetch} className="pt-32" />;
  if (!geometry.data) return <div className="grid h-full place-items-center text-muted" role="status">Loading the city model</div>;
  return <Explorer city={geometry.data} />;
}

function Explorer({ city }) {
  const { selected, layers, mode, clock, camera, quality, district } = useCity3d();
  const { select, open, setMode, toggleLayer, setView, focus } = useCity3d.getState();
  const saved = useAuth((s) => s.user.preferences);
  const now = useNow();
  const hour = clock.live ? now : clock.hour;
  const day = dayOfYear(new Date());
  const step = clock.live ? null : Math.floor(hour * 2) / 2;
  const at = useMemo(() => (step === null ? null : momentAt(step)), [step]);
  const { state, query } = useCityState(at);
  const [panel, setPanel] = useState(() => matchMedia('(min-width: 1024px)').matches);
  const [full, setFull] = useState(false);
  const stage = useRef(null);
  const [params, setParams] = useSearchParams();
  const canEdit = useCan('infrastructure:write');

  // Links from other pages arrive as ?open=building:BLD-0071.
  const wanted = params.get('open');
  useEffect(() => {
    if (!wanted) return;
    const [kind, code] = wanted.split(':');
    const list = { building: city.buildings, road: city.roads, intersection: city.intersections, sensor: city.sensors, district: city.districts }[kind];
    if (list?.some((x) => x.code === code)) { open({ kind, code }); if (kind === 'sensor' && !useCity3d.getState().layers.sensors) toggleLayer('sensors'); }
    setParams({}, { replace: true });
  }, [wanted]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => select(null), [select]);
  useEffect(() => { const on = () => setFull(Boolean(document.fullscreenElement)); document.addEventListener('fullscreenchange', on); return () => document.removeEventListener('fullscreenchange', on); }, []);

  const analysis = ANALYSIS.has(mode);
  const energy = useMemo(() => state && energyPaint(city, state.buildings, mode === 'energy' ? 1 : 0.62), [city, state, mode]);
  const field = useMemo(() => state && { ...districtField(city, state.districts), strength: mode === 'pollution' ? 1 : 0.7 }, [city, state, mode]);
  const paint = useMemo(() => ({
    roads: mode === 'traffic' && state ? roadPaint(state.roads, 1) : undefined,
    buildings: mode === 'energy' || (layers.energy && !analysis) ? energy?.colors : mode === 'infrastructure' ? Object.assign(Object.fromEntries(city.buildings.filter((b) => b.status !== 'operational' || b.service || b.type === 'civic').map((b) => [b.code, b.status === 'maintenance' ? '#ffb547' : b.status === 'closed' ? '#ff5268' : FACILITY])), { strength: 0.9 }) : undefined,
  }), [mode, analysis, state, layers.energy, energy, city]);
  const showField = mode === 'pollution' || (layers.pollution && !analysis);
  const legend = analysis ? mode : layers.pollution ? 'pollution' : layers.energy ? 'energy' : null;
  const appearance = analysis ? mode : phaseOf(hour, day);

  const pick = useCallback((item) => select(item), [select]);
  const measured = useCallback((m) => useCity3d.setState({ measured: m }), []);
  const flat = useMemo(() => ({ ...layers, energy: layers.energy || mode === 'energy' }), [layers, mode]);

  return (
    <div ref={stage} className="relative flex h-full bg-bg">
      <h1 className="sr-only">3D city</h1>
      {panel && (
        <aside aria-label="City controls" className={cn('z-20 flex w-66 shrink-0 flex-col border-r bg-panel max-lg:absolute max-lg:shadow-pop max-sm:inset-y-0 max-sm:left-0 sm:max-lg:left-3', FLOATING)}>
          <div className="flex items-center gap-1 border-b p-3"><div className="min-w-0 flex-1"><FindObject city={city} onOpen={(o) => { open(o); if (o.kind === 'sensor' && !layers.sensors) toggleLayer('sensors'); }} /></div><IconButton label="Hide controls" icon={PanelLeftClose} size="icon-sm" onClick={() => setPanel(false)} /></div>
          <div className="min-h-0 flex-1 overflow-y-auto">
            <Section title="Appearance">
              <div role="radiogroup" aria-label="Appearance" className="grid">
                {Object.entries(MODES).map(([value, name]) => <button key={value} type="button" role="radio" aria-checked={appearance === value} onClick={() => setMode(value, day)} className="flex h-8 items-center gap-2.5 rounded-sm px-2 text-left text-muted transition-colors hover:bg-surface hover:text-text aria-checked:bg-raised aria-checked:font-medium aria-checked:text-text pointer-coarse:h-11"><span className={cn('size-2 rounded-full border border-muted', appearance === value && 'border-primary bg-primary')} aria-hidden />{name}</button>)}
              </div>
            </Section>
            <Section title="Layers">
              {Object.entries(LAYERS).map(([key, name]) => <div key={key} className="flex h-8 items-center justify-between gap-3 px-2 pointer-coarse:h-11"><span>{name}</span><Switch label={name} checked={layers[key]} onChange={() => toggleLayer(key)} /></div>)}
            </Section>
            <Section title="District">
              <div className="grid gap-2 px-2 pb-1"><Select aria-label="Fly to a district" placeholder="Whole city" options={DISTRICT_OPTIONS} value={district} onChange={(code) => { if (code) { focus({ kind: 'district', code }); select({ kind: 'district', code }); } else { useCity3d.setState({ district: '' }); select(null); setView('orbit'); } }} /></div>
            </Section>
          </div>
        </aside>
      )}

      <div className="relative min-w-0 flex-1">
        <CityView
          className="absolute inset-0" city={city} states={state?.roads} layers={flat} paint={paint} field={showField ? field : null} analysis={analysis} hour={hour} dayOfYear={day} weather={state?.weather}
          camera={camera} selected={selected} onPick={pick} quality={quality ?? saved.graphics} reducedMotion={saved.reducedMotion} labels={camera.view !== 'free'} onMeasure={measured}
        />
        <div className="pointer-events-none absolute inset-x-3 top-3 flex items-start justify-between gap-2 *:pointer-events-auto">
          <div>{!panel && <Button size="sm" className="bg-panel" onClick={() => setPanel(true)}><PanelLeftOpen aria-hidden /><span className="max-sm:sr-only">Controls</span></Button>}</div>
          <div className="flex items-center gap-1 rounded-lg border border-line-strong bg-panel/95 p-1">
            {webglAvailable() && <><Segmented label="Camera" size="sm" className="border-0 bg-transparent p-0 max-sm:[&_button]:px-2 max-sm:[&_button]:text-[0px]" value={camera.focus ? '' : camera.view} onChange={setView} options={VIEWS} />
            <IconButton label="Reset the camera" icon={RotateCcw} size="icon-sm" onClick={() => { useCity3d.setState({ district: '' }); setView('orbit'); }} />
            <GraphicsMenu value={quality ?? saved.graphics} /></>}
            <IconButton label={full ? 'Leave full screen' : 'Full screen'} icon={full ? Minimize : Maximize} size="icon-sm" onClick={() => (full ? document.exitFullscreen() : stage.current.requestFullscreen?.())} />
          </div>
        </div>
        <div className="pointer-events-none absolute inset-x-3 bottom-3 flex flex-col items-start gap-2 *:pointer-events-auto">
          <Legend kind={legend} high={energy?.high} field={field} />
          <div className="w-full max-w-xl"><TimeBar hour={hour} pending={query.isFetching && !clock.live} /></div>
        </div>
      </div>

      {selected && (
        <aside aria-label="Details" className={cn('z-20 flex w-80 shrink-0 animate-fade flex-col border-l bg-panel max-lg:absolute max-lg:shadow-pop max-sm:inset-x-0 max-sm:bottom-0 max-sm:h-[55%] max-sm:w-full max-sm:border-t max-sm:border-l-0 sm:max-lg:right-3', FLOATING)}>
          <div className="flex h-11 shrink-0 items-center justify-between border-b pr-1.5 pl-4">{webglAvailable() ? <Button size="sm" variant="ghost" className="-ml-2.5" onClick={() => focus(selected)}><Building aria-hidden />Focus camera</Button> : <span className="text-muted">Details</span>}<IconButton label="Close details" icon={X} size="icon-sm" onClick={() => select(null)} /></div>
          <div className="min-h-0 flex-1 overflow-y-auto p-4">
            <ObjectDetails key={selected.code} {...selected} actions={(item) => canEdit && <Button asChild size="sm" className="justify-self-start"><Link to={`/app/infrastructure?type=${selected.kind}&edit=${item.code}`}><SlidersHorizontal aria-hidden />Edit record</Link></Button>} />
          </div>
        </aside>
      )}
    </div>
  );
}

// On a tablet the side panels float between the view buttons and the clock, so both stay usable.
const FLOATING = 'sm:max-lg:top-17 sm:max-lg:max-h-[max(calc(100%-9.5rem),16rem)] sm:max-lg:overflow-hidden sm:max-lg:rounded-lg sm:max-lg:border sm:max-lg:border-line-strong';

const Section = ({ title, children }) => <section className="border-b px-1.5 py-3 last:border-0"><h2 className="mb-1.5 px-2 text-sm font-semibold">{title}</h2>{children}</section>;

function GraphicsMenu({ value }) {
  const m = useCity3d((s) => s.measured);
  return (
    <Popover className="w-64 p-3" trigger={<Button variant="ghost" size="icon-sm" aria-label="Graphics quality" title="Graphics quality"><Gauge aria-hidden /></Button>}>
      <p className="mb-2 font-semibold">Graphics quality</p>
      <Select aria-label="Graphics quality" options={QUALITIES} value={value} onChange={(q) => useCity3d.setState({ quality: q })} />
      <p className="mt-1.5 text-sm text-muted">For this visit. Your default is in Settings.</p>
      {m && <dl className="num mt-3 grid grid-cols-3 gap-2 border-t pt-3 text-sm">{[['Frames', `${m.fps}/s`], ['Draw calls', num(m.calls)], ['Triangles', compact(m.triangles)]].map(([k, v]) => <div key={k}><dt className="text-xs text-muted">{k}</dt><dd className="font-medium">{v}</dd></div>)}</dl>}
      {m && <p className="mt-2 text-sm text-muted">Measured now at {label(m.level).toLowerCase()} quality.</p>}
    </Popover>
  );
}
