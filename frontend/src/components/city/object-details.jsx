import { ArrowUpRight, CircleAlert } from 'lucide-react';
import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { Facts } from '@/components/panel.jsx';
import { LineChart } from '@/components/charts/chart.jsx';
import { Badge, StatusBadge } from '@/components/ui/badge.jsx';
import { Button } from '@/components/ui/button.jsx';
import { Loaded, Skeleton, SkeletonRows } from '@/components/ui/states.jsx';
import { congestionLevel, districtName, SENSOR_LABELS } from '@/lib/domain.js';
import { ago, inUnits, label, num, pct, power } from '@/lib/format.js';
import { useGet } from '@/lib/query.js';
import { useAuth } from '@/stores/auth.js';

export const PATHS = { building: '/buildings', road: '/roads', intersection: '/intersections', sensor: '/sensors', district: '/districts', asset: '/assets' };
const join = ([value, unit]) => `${value} ${unit}`.trim();
const useUnits = () => { const system = useAuth((s) => s.user?.preferences.units); return (value, unit, digits = 0) => { const [v, u] = inUnits(value, unit, system); return `${num(v, digits)} ${u}`; }; };
const congestion = (c) => (c < 0 ? 'Closed' : `${pct(c)}, ${congestionLevel(c).toLowerCase()}`);

const ASSETS = { streetlight: 'Streetlights', park: 'Park' };

// Now: what the model says at this moment. About: what the record holds.
const VIEWS = {
  building: (b, units) => ({
    kind: `${label(b.type)} building`,
    now: b.live && [['Demand', join(power(b.live.demandKw))], b.solarKw > 0 && ['Solar output', join(power(b.live.solarKw))], ['People inside', `${num(b.live.occupants)} of ${num(b.capacity)}`], ['Occupancy', pct(b.live.occupancy)]],
    about: [['Floors', num(b.floors)], ['Height', units(b.height, 'm')], ['Floor area', `${num(b.grossArea)} m²`], ['Built', b.yearBuilt], ['Efficiency', pct(b.efficiency)], ['Solar capacity', b.solarKw ? join(power(b.solarKw)) : 'None']],
  }),
  road: (r, units) => ({
    kind: r.isBridge ? 'Bridge' : { ring: 'Ring road', arterial: 'Arterial road' }[r.kind] ?? 'Local street',
    now: r.live && [['Congestion', congestion(r.live.congestion)], ['Speed', units(r.live.speed, 'km/h')], ['Flow', `${num(r.live.volume)} veh/h`], ['Vehicles', num(r.live.vehicles)], ['Travel time', r.live.travelTime ? `${num(r.live.travelTime)} s` : 'n/a'], ['Level of service', r.live.los]],
    about: [['Length', units(r.length, 'm')], ['Speed limit', units(r.speedLimit, 'km/h')], ['Lanes each way', r.lanes], ['Between', `${r.from} and ${r.to}`]],
  }),
  intersection: (n) => ({
    kind: n.signalized ? 'Signalled intersection' : 'Priority intersection',
    about: [['Approaches', n.degree], n.signalized && ['Signal cycle', `${n.cycleSeconds} s`], n.signalized && ['Green share', pct(n.greenShare)]],
  }),
  asset: (a) => ({
    kind: ASSETS[a.type],
    about: [a.type === 'park' ? ['Green area', `${num(a.quantity)} m²`] : ['Lamps', num(a.quantity)], a.road && ['Road', a.road], ['Position', `${num(a.x)}, ${num(a.z)}`]],
  }),
  sensor: (s, units) => ({
    kind: `${SENSOR_LABELS[s.type]} sensor`,
    now: [['Reading', s.live ? units(s.live.value, s.live.unit, s.live.unit === '°C' ? 1 : 0) : 'No signal'], ['Last update', ago(s.live?.at)]],
    about: [s.road && ['Road', s.road], s.building && ['Building', s.building], ['Position', `${num(s.x)}, ${num(s.z)}`]],
  }),
};

function IntersectionNow({ code }) {
  const { data } = useGet('/traffic/intersections', null, { refetchInterval: 20e3 });
  const n = data?.find((x) => x.code === code);
  return n ? <Group title="Now, modelled" items={[['Volume', `${num(n.volume)} veh/h`], ['Average delay', `${num(n.delay)} s`], ['Congestion', congestion(n.congestion)], ['Level of service', n.los]]} /> : null;
}

function SensorHistory({ code }) {
  const query = useGet(`/sensors/${code}/readings`, { hours: 24 });
  const points = useMemo(() => query.data?.points.map((p) => ({ x: new Date(p.at).getTime(), value: p.value })) ?? [], [query.data]);
  return <Loaded query={query} skeleton={<Skeleton className="h-36" />}>{(d) => (points.length ? <div className="-mx-2"><LineChart data={points} series={[{ key: 'value', label: 'Reading' }]} unit={d.unit} digits={1} height={150} area label="Last 24 hours" /></div> : <p className="text-muted">No readings in the last 24 hours.</p>)}</Loaded>;
}

function District({ code }) {
  const query = useGet(`/districts/${code}`, null, { refetchInterval: 20e3, placeholderData: undefined });
  return (
    <Loaded query={query} skeleton={<SkeletonRows rows={7} />}>
      {(d) => (
        <div className="grid gap-4">
          <div><h2 className="text-lg font-semibold">{d.name}</h2><p className="mt-0.5 text-sm text-muted">{d.description}</p></div>
          <Group title="Now, modelled" items={[['Vehicles', num(d.live.traffic.vehicles)], ['Congestion', congestion(d.live.traffic.congestion)], ['Demand', join(power(d.live.energy.demandKw))], ['Solar output', join(power(d.live.energy.solarKw))], ['Air quality index', num(d.live.environment.aqi)], ['PM2.5', `${num(d.live.environment.pm25, 1)} µg/m³`], ['Noise', `${num(d.live.environment.noise)} dB`]]} />
          <Group title="Record" items={[['Residents', num(d.population)], ['Buildings', num(d.counts.buildings)], ['Roads', num(d.counts.roads)], ['Sensors', num(d.counts.sensors)], ['Green area', pct(d.greenAreaM2 / d.areaM2)]]} />
          <Button asChild size="sm" className="justify-self-start"><Link to={`/app/reports?district=${d.code}`}>District history<ArrowUpRight aria-hidden /></Link></Button>
        </div>
      )}
    </Loaded>
  );
}
const Group = ({ title, items }) => <section><h3 className="mb-2 border-b pb-1.5 font-medium">{title}</h3><Facts items={items.filter(Boolean)} /></section>;

export function ObjectDetails({ kind, code, actions }) {
  const units = useUnits();
  const query = useGet(kind === 'district' ? null : `${PATHS[kind]}/${code}`, null, { refetchInterval: 20e3, placeholderData: undefined });
  if (kind === 'district') return <District code={code} />;
  return (
    <Loaded query={query} skeleton={<SkeletonRows rows={7} />}>
      {(item) => {
        const view = VIEWS[kind](item, units);
        return (
          <div className="grid gap-4">
            <div>
              <h2 className="text-lg leading-6 font-semibold text-balance break-words">{item.name}</h2>
              <p className="mt-0.5 text-sm text-muted">{view.kind}, {districtName(item.district)}</p>
              <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1"><StatusBadge status={item.status} />{item.service && <Badge tone="info" icon={CircleAlert}>{label(item.service)} service</Badge>}<span className="num text-sm text-muted">{item.code}</span></div>
            </div>
            {kind === 'intersection' ? <IntersectionNow code={code} /> : view.now && <Group title="Now, modelled" items={view.now} />}
            {kind === 'sensor' && <section><h3 className="mb-1 border-b pb-1.5 font-medium">Last 24 hours</h3><SensorHistory code={code} /></section>}
            <Group title="Record" items={view.about} />
            {actions?.(item)}
          </div>
        );
      }}
    </Loaded>
  );
}
