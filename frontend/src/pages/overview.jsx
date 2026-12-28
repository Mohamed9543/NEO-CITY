import { FileText, FlaskConical, Siren } from 'lucide-react';
import { Link } from 'react-router-dom';
import { ChartPanel, timePoints } from '@/components/charts/chart.jsx';
import { LiveCity } from '@/components/city/live-city.jsx';
import { PageHeader, Panel } from '@/components/panel.jsx';
import { ReadoutStrip } from '@/components/readout.jsx';
import { Badge, StatusBadge } from '@/components/ui/badge.jsx';
import { Empty, ErrorState, Loaded } from '@/components/ui/states.jsx';
import { useMemo } from 'react';
import { aqiTone, congestionLevel, districtName, SEVERITY_TONE } from '@/lib/domain.js';
import { ago, label, num, pct, power } from '@/lib/format.js';
import { useGet } from '@/lib/query.js';
import { useCitySlug } from '@/stores/auth.js';
import { useLive } from '@/stores/live.js';

const TRAFFIC = [{ key: 'congestion', label: 'Congestion', digits: 1 }];
const ENERGY = [{ key: 'demand', label: 'Demand', digits: 1 }, { key: 'renewable', label: 'Renewable supply', digits: 1 }];
const AIR = [{ key: 'pm25', label: 'PM2.5', digits: 1 }, { key: 'pm10', label: 'PM10', digits: 1 }];
const congestion = (d) => timePoints(d).map((p) => ({ x: p.x, congestion: p.congestion * 100 }));
const supply = (d) => timePoints(d).map((p) => ({ x: p.x, demand: p.demandKwh / 1000, renewable: p.renewableKwh / 1000 }));
const ICONS = { alert: Siren, simulation: FlaskConical, report: FileText };
const linkOf = (a) => ({ alert: `/app/alerts?alert=${a.code}`, simulation: `/app/simulations/${a.code}`, report: `/app/reports?report=${a.code}` })[a.kind];

export default function Overview() {
  const slug = useCitySlug();
  const query = useGet(`/cities/${slug}/overview`, null, { refetchInterval: 60e3 });
  const o = query.data;
  const range = useMemo(() => { const to = new Date(); return { from: new Date(to - 2 * 864e5).toISOString(), to: to.toISOString() }; }, []);
  const [traffic, energy, air] = [useGet('/analytics/traffic', range), useGet('/analytics/energy', range), useGet('/analytics/environment', range)];
  if (query.isError && !o) return <ErrorState error={query.error} onRetry={query.refetch} />;
  const items = o ? [
    { label: 'Population', value: num(o.population), note: 'Residents in the model', to: '/app/infrastructure' },
    { label: 'Active vehicles', value: num(o.traffic.activeVehicles), note: `${num(o.traffic.averageSpeed)} km/h average`, to: '/app/traffic' },
    { label: 'Traffic congestion', value: pct(o.traffic.congestion), note: congestionLevel(o.traffic.congestion), tone: o.traffic.congestion < 0.3 ? 'success' : o.traffic.congestion < 0.5 ? 'warning' : 'danger', to: '/app/traffic' },
    { label: 'Energy consumption', ...unit(power(o.energy.demandKw)), note: `${power(Math.max(0, o.energy.demandKw - o.energy.solarKw - o.energy.windKw)).join(' ')} from the grid`, to: '/app/energy' },
    { label: 'Renewable share', value: pct(o.energy.renewableRatio), note: `${power(o.energy.windKw).join(' ')} wind, ${power(o.energy.solarKw).join(' ')} solar`, to: '/app/energy' },
    { label: 'Air quality index', value: num(o.air.aqi), note: o.air.category ?? '', tone: aqiTone(o.air.aqi), to: '/app/environment' },
    { label: 'Active sensors', value: num(o.sensors.online + o.sensors.degraded), unit: `of ${o.sensors.total}`, note: o.sensors.offline ? `${o.sensors.offline} offline` : 'All reporting', tone: o.sensors.offline ? 'warning' : 'success', to: '/app/monitoring' },
    { label: 'Critical alerts', value: num(o.alerts.critical), note: `${num(o.alerts.open)} open in total`, tone: o.alerts.critical ? 'danger' : undefined, to: '/app/alerts' },
  ] : ['Population', 'Active vehicles', 'Traffic congestion', 'Energy consumption', 'Renewable share', 'Air quality index', 'Active sensors', 'Critical alerts'].map((l) => ({ label: l }));

  return (
    <>
      <PageHeader title="Neo City now" description="Demonstration data from a deterministic city model. Every figure updates while this page is open." />
      <ReadoutStrip label="City indicators" items={items} loading={!o} />
      <div className="mt-4 grid gap-4 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <Panel title="City" note={`Live view, ${o ? `${num(o.weather.temperature)} °C` : ''}${o ? `, wind ${num(o.weather.windSpeed)} m/s` : ''}`} bodyClassName="overflow-hidden rounded-b-lg"><LiveCity className="h-96 xl:h-full xl:min-h-112" /></Panel>
        <div className="grid min-w-0 gap-4 md:grid-cols-2 xl:grid-cols-1">
          <OpenAlerts />
          <Activity />
        </div>
      </div>
      <div className="mt-4 grid gap-4 lg:grid-cols-2 2xl:grid-cols-3">
        <ChartPanel title="Congestion" note="Time lost against free flow, %, last 48 hours" query={traffic} select={congestion} series={TRAFFIC} unit="%" digits={1} area height={200} />
        <ChartPanel title="Demand and renewable supply" note="MWh per hour, last 48 hours" query={energy} select={supply} series={ENERGY} unit="MWh" digits={1} height={200} />
        <ChartPanel title="Particulate matter" note="City average, µg/m³, last 48 hours" query={air} select={timePoints} series={AIR} unit="µg/m³" digits={1} height={200} className="lg:col-span-2 2xl:col-span-1" />
      </div>
      <SystemHealth sensors={o?.sensors} />
    </>
  );
}
const unit = ([value, u]) => ({ value, unit: u });

function OpenAlerts() {
  const query = useGet('/alerts', { status: 'active', limit: 5 });
  return (
    <Panel title="Open alerts" actions={<Link to="/app/alerts" className="text-sm font-medium text-primary hover:underline">All alerts</Link>}>
      <Loaded query={query} empty={<Empty title="No open alerts">New ones appear here as soon as they are raised.</Empty>}>
        {(alerts) => (
          <ul>
            {alerts.map((a) => (
              <li key={a.id} className="border-b last:border-0"><Link to={`/app/alerts?alert=${a.code}`} className="flex items-start justify-between gap-3 px-4 py-2.5 hover:bg-surface"><span className="min-w-0"><span className="block truncate font-medium">{a.title}</span><span className="text-sm text-muted">{districtName(a.district)}, {ago(a.createdAt)}</span></span><Badge tone={SEVERITY_TONE[a.severity]}>{label(a.severity)}</Badge></Link></li>
            ))}
          </ul>
        )}
      </Loaded>
    </Panel>
  );
}
function Activity() {
  const query = useGet('/analytics/activity', null, { refetchInterval: 60e3 });
  return (
    <Panel title="Recent activity">
      <Loaded query={query} empty={<Empty title="Nothing has happened yet">Alerts, simulations and reports are listed here.</Empty>}>
        {(events) => (
          <ul>
            {events.slice(0, 6).map((e) => {
              const Icon = ICONS[e.kind];
              return <li key={`${e.kind}${e.code}`} className="border-b last:border-0"><Link to={linkOf(e)} className="flex gap-3 px-4 py-2 hover:bg-surface"><Icon className="mt-0.5 size-4 shrink-0 text-muted" aria-hidden /><span className="min-w-0"><span className="block truncate">{e.title}</span><span className="block truncate text-sm text-muted">{label(e.action)} by {e.by}, {ago(e.at)}</span></span></Link></li>;
            })}
          </ul>
        )}
      </Loaded>
    </Panel>
  );
}
function SystemHealth({ sensors }) {
  const { data, isError } = useGet('/analytics/status', null, { refetchInterval: 60e3 });
  const live = useLive((s) => s.status);
  const rows = [['API', isError ? 'down' : data?.api], ['Database', data?.database], ['Simulation service', data?.simulation], ['Live connection', live === 'live' ? 'up' : live === 'offline' ? 'down' : undefined], ['NEO AI', data?.ai], ['Sensor network', sensors && (sensors.offline / sensors.total > 0.1 ? 'degraded' : 'up')]];
  return (
    <Panel title="System health" className="mt-4">
      <dl className="grid grid-cols-2 gap-x-6 gap-y-3 px-4 py-3 sm:grid-cols-3 lg:grid-cols-6">{rows.map(([name, status]) => <div key={name}><dt className="text-sm text-muted">{name}</dt><dd>{status ? <StatusBadge status={status} /> : <span className="text-sm text-muted">Checking</span>}</dd></div>)}</dl>
    </Panel>
  );
}
