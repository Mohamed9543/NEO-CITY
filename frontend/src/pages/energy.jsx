import { useMemo, useState } from 'react';
import { ChartPanel, timePoints } from '@/components/charts/chart.jsx';
import { LiveCity } from '@/components/city/live-city.jsx';
import { ObjectDetails } from '@/components/city/object-details.jsx';
import { PageHeader, Panel } from '@/components/panel.jsx';
import { usePeriod } from '@/components/period.jsx';
import { ReadoutStrip } from '@/components/readout.jsx';
import { Select } from '@/components/ui/field.jsx';
import { Drawer } from '@/components/ui/overlay.jsx';
import { ErrorState, Loaded } from '@/components/ui/states.jsx';
import { DataTable, Pager } from '@/components/ui/table.jsx';
import { ScenarioForm } from '@/features/simulations/scenario-form.jsx';
import { DISTRICT_OPTIONS, districtName } from '@/lib/domain.js';
import { label, num, pct, power } from '@/lib/format.js';
import { useGet } from '@/lib/query.js';

const SUPPLY = [{ key: 'demand', label: 'Demand' }, { key: 'renewable', label: 'Renewable supply' }];
const EMISSIONS = [{ key: 'emissions', label: 'Emissions', digits: 1 }];
const supply = (d) => timePoints(d).map((p) => ({ x: p.x, demand: p.demandKwh / 1000, renewable: p.renewableKwh / 1000 }));
const emissions = (d) => timePoints(d).map((p) => ({ x: p.x, emissions: p.emissionsKg / 1000 }));
const byDistrict = (d) => d.districts.map((x) => ({ name: districtName(x.district), value: x.demandKw / 1000 })).sort((a, b) => b.value - a.value);
const watts = ([value, unit]) => ({ value, unit });
const SORTS = [{ value: 'demand', label: 'Highest demand' }, { value: 'intensity', label: 'Highest intensity' }, { value: 'efficiency', label: 'Least efficient' }, { value: 'solar', label: 'Most solar capacity' }];

export default function Energy() {
  const overview = useGet('/energy/overview', null, { refetchInterval: 20e3 });
  const e = overview.data;
  const period = usePeriod('7');
  const history = useGet('/analytics/energy', period.params);
  const per = history.data?.unit === 'day' ? 'per day' : 'per hour';
  const [selected, setSelected] = useState(null);
  if (overview.isError && !e) return <ErrorState error={overview.error} onRetry={overview.refetch} />;
  const items = e ? [
    { label: 'Consumption', ...watts(power(e.demandKw)), note: `${power(e.gridKw).join(' ')} from the grid` },
    { label: 'Renewable output', ...watts(power(e.solarKw + e.windKw)), note: `${pct(e.renewableRatio)} of demand` },
    { label: 'Solar', ...watts(power(e.solarKw)), note: `${power(e.solarCapacityKw).join(' ')} on ${num(e.solarBuildings)} roofs` },
    { label: 'Building efficiency', value: pct(e.averageEfficiency), note: 'Weighted by floor area' },
    { label: 'Estimated emissions', value: num(e.emissionsKgPerHour / 1000, 1), unit: 't CO₂/h', note: 'From grid electricity' },
  ] : ['Consumption', 'Renewable output', 'Solar', 'Building efficiency', 'Estimated emissions'].map((l) => ({ label: l }));
  return (
    <>
      <PageHeader title="Energy" description="Modelled building demand, rooftop solar and the city wind farm. Solar roofs are highlighted on the map." />
      <ReadoutStrip label="Energy indicators" items={items} loading={!e} />
      <div className="mt-4 grid gap-4 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <Panel title="Demand by building" bodyClassName="overflow-hidden rounded-b-lg"><LiveCity view="energy" className="h-104" selected={selected} onPick={setSelected} /></Panel>
        <Panel title="Try a change" note="Runs the energy engine over a simulated week" bodyClassName="p-4"><ScenarioForm type="energy" only={['solarAdoption', 'consumptionCut', 'windCapacity', 'efficiencyGain', 'season']} preset={{ days: 7 }} /></Panel>
      </div>
      <div className="mt-6 mb-3 flex flex-wrap items-center justify-between gap-3"><h2 className="text-lg font-semibold">History</h2>{period.controls}</div>
      <div className="grid gap-4 lg:grid-cols-2">
        <ChartPanel title="Demand and renewable supply" note={`MWh ${per}`} query={history} select={supply} series={SUPPLY} unit="MWh" digits={1} />
        <ChartPanel title="Estimated emissions" note={`Tonnes of CO₂ ${per}`} query={history} select={emissions} series={EMISSIONS} unit="t" digits={1} area />
        <ChartPanel title="Consumption by district" note="MW, now" kind="bars" query={overview} select={byDistrict} series={[{ key: 'value', label: 'Demand' }]} unit="MW" digits={1} className="lg:col-span-2" />
      </div>
      <Buildings onOpen={(b) => setSelected({ kind: 'building', code: b.code })} />
      <Drawer open={Boolean(selected)} onOpenChange={() => setSelected(null)} title="Details">{selected && <ObjectDetails {...selected} />}</Drawer>
    </>
  );
}

const COLUMNS = [
  { key: 'name', label: 'Building' }, { key: 'type', label: 'Use', render: (b) => label(b.type) }, { key: 'district', label: 'District', render: (b) => districtName(b.district) },
  { key: 'demandKw', label: 'Demand (kW)', align: 'right', render: (b) => num(b.demandKw) }, { key: 'intensity', label: 'Intensity (W/m²)', align: 'right', render: (b) => num(b.intensity, 1) }, { key: 'efficiency', label: 'Efficiency', align: 'right', render: (b) => pct(b.efficiency) }, { key: 'solarCapacityKw', label: 'Solar capacity (kW)', align: 'right', render: (b) => (b.solarCapacityKw ? num(b.solarCapacityKw) : 'None') },
];
function Buildings({ onOpen }) {
  const [sort, setSort] = useState('demand');
  const [district, setDistrict] = useState('');
  const [page, setPage] = useState(1);
  const params = useMemo(() => ({ sort, district: district || undefined, page, limit: 10 }), [sort, district, page]);
  const query = useGet('/energy/buildings', params, { withMeta: true });
  return (
    <Panel title="Buildings" className="mt-4" actions={<><Select aria-label="Sort by" className="w-48" options={SORTS} value={sort} onChange={(v) => { setSort(v); setPage(1); }} /><Select aria-label="District" className="w-48" placeholder="All districts" options={DISTRICT_OPTIONS} value={district} onChange={(v) => { setDistrict(v); setPage(1); }} /></>}>
      <Loaded query={query}>{({ data, meta }) => <><DataTable caption="Energy use by building" columns={COLUMNS} rows={data} onOpen={onOpen} /><Pager meta={meta} onPage={setPage} /></>}</Loaded>
    </Panel>
  );
}
