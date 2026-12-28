import { useMemo, useState } from 'react';
import { ChartPanel, timePoints } from '@/components/charts/chart.jsx';
import { LiveCity } from '@/components/city/live-city.jsx';
import { PageHeader, Panel } from '@/components/panel.jsx';
import { usePeriod } from '@/components/period.jsx';
import { ReadoutStrip } from '@/components/readout.jsx';
import { Badge } from '@/components/ui/badge.jsx';
import { Segmented } from '@/components/ui/controls.jsx';
import { ErrorState, Loaded } from '@/components/ui/states.jsx';
import { DataTable } from '@/components/ui/table.jsx';
import { ScenarioForm } from '@/features/simulations/scenario-form.jsx';
import { aqiTone, districtName } from '@/lib/domain.js';
import { inUnits, num } from '@/lib/format.js';
import { useGet } from '@/lib/query.js';
import { useAuth } from '@/stores/auth.js';

// One measure at a time, because their units differ.
const MEASURES = {
  particles: { label: 'Particles', unit: 'µg/m³', digits: 1, series: [{ key: 'pm25', label: 'PM2.5' }, { key: 'pm10', label: 'PM10' }] },
  aqi: { label: 'AQI', unit: '', digits: 0, series: [{ key: 'aqi', label: 'Air quality index' }] },
  co2: { label: 'CO₂', unit: 'ppm', digits: 0, series: [{ key: 'co2', label: 'CO₂' }] },
  noise: { label: 'Noise', unit: 'dB', digits: 1, series: [{ key: 'noise', label: 'Noise' }] },
  temperature: { label: 'Temperature', unit: '°C', digits: 1, series: [{ key: 'temperature', label: 'Temperature' }] },
  humidity: { label: 'Humidity', unit: '%', digits: 0, series: [{ key: 'humidity', label: 'Relative humidity' }] },
};

export default function Environment() {
  const units = useAuth((s) => s.user.preferences.units);
  const overview = useGet('/environment/overview', null, { refetchInterval: 20e3 });
  const e = overview.data;
  const period = usePeriod('7');
  const history = useGet('/analytics/environment', period.params);
  const [measure, setMeasure] = useState('particles');
  const m = MEASURES[measure];
  const compare = useMemo(() => (d) => d.districts.map((x) => ({ name: districtName(x.district), ...x })).sort((a, b) => b[m.series[0].key] - a[m.series[0].key]), [m]);
  if (overview.isError && !e) return <ErrorState error={overview.error} onRetry={overview.refetch} />;
  const [temperature, degrees] = inUnits(e?.temperature, '°C', units);
  const items = e ? [
    { label: 'Air quality index', value: num(e.aqi), note: e.category, tone: aqiTone(e.aqi) }, { label: 'PM2.5', value: num(e.pm25, 1), unit: 'µg/m³' }, { label: 'PM10', value: num(e.pm10, 1), unit: 'µg/m³' }, { label: 'CO₂', value: num(e.co2), unit: 'ppm' },
    { label: 'Temperature', value: num(temperature, 1), unit: degrees }, { label: 'Humidity', value: num(e.humidity), unit: '%' }, { label: 'Noise', value: num(e.noise), unit: 'dB' },
  ] : ['Air quality index', 'PM2.5', 'PM10', 'CO₂', 'Temperature', 'Humidity', 'Noise'].map((label) => ({ label }));
  return (
    <>
      <PageHeader title="Environment" description="Simulated conditions, calculated from modelled traffic, energy use, industry and weather. These are not environmental measurements." />
      <ReadoutStrip label="Environmental indicators" items={items} loading={!e} />
      <div className="mt-4 grid gap-4 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <Panel title="PM2.5 now" note="District values blended by distance" bodyClassName="overflow-hidden rounded-b-lg"><LiveCity view="pollution" className="h-104" /></Panel>
        <Panel title="Try a change" note="Runs the PM2.5 dispersion engine" bodyClassName="p-4"><ScenarioForm type="pollution" only={['trafficChange', 'evShare', 'industryChange', 'greenIncrease', 'windSpeed']} /></Panel>
      </div>
      <Panel title="Districts" className="mt-4">
        <Loaded query={overview}>
          {(d) => (
            <DataTable caption="Conditions by district" rowKey={(r) => r.district} rows={[...d.districts].sort((a, b) => b.aqi - a.aqi)} columns={[
              { key: 'district', label: 'District', render: (r) => <span className="font-medium">{districtName(r.district)}</span> }, { key: 'aqi', label: 'AQI', render: (r) => <Badge tone={aqiTone(r.aqi)}>{`${num(r.aqi)}, ${r.category.toLowerCase()}`}</Badge> },
              ...[['pm25', 'PM2.5 (µg/m³)', 1], ['pm10', 'PM10 (µg/m³)', 1], ['co2', 'CO₂ (ppm)', 0], ['noise', 'Noise (dB)', 0], ['temperature', 'Temperature (°C)', 1], ['humidity', 'Humidity (%)', 0]].map(([key, label, digits]) => ({ key, label, align: 'right', render: (r) => num(r[key], digits) })),
            ]} />
          )}
        </Loaded>
      </Panel>
      <div className="mt-6 mb-3 flex flex-wrap items-center justify-between gap-3"><h2 className="text-lg font-semibold">History</h2>{period.controls}</div>
      <Segmented label="Measure" value={measure} onChange={setMeasure} options={Object.entries(MEASURES).map(([value, x]) => ({ value, label: x.label }))} className="mb-3 max-w-full overflow-x-auto" />
      <div className="grid gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <ChartPanel key={measure} title={`${m.label} over time`} note={m.unit ? `Average, ${m.unit}` : 'Average'} query={history} select={timePoints} series={m.series} unit={m.unit} digits={m.digits} height={260} area={m.series.length === 1} />
        <ChartPanel key={`${measure}d`} title={`${m.label} by district`} note="Average for the period" kind="bars" query={history} select={compare} series={m.series} unit={m.unit} digits={m.digits} />
      </div>
    </>
  );
}
