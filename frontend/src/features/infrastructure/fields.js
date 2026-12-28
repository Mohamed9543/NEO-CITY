import { label } from '@/lib/format.js';

export const STATUSES = { building: ['operational', 'maintenance', 'closed'], road: ['open', 'restricted', 'closed'], intersection: ['operational', 'flashing', 'offline'], sensor: ['online', 'degraded', 'offline'], asset: ['operational', 'maintenance', 'offline'] };
// Everything a change to the city can affect.
export const REFRESH = ['/buildings', '/roads', '/intersections', '/sensors', '/assets', '/cities', '/districts', '/traffic', '/energy', '/environment'];

const options = (values) => values.map((value) => ({ value, label: label(value) }));
const status = (kind) => ({ key: 'status', label: 'Status', options: options(STATUSES[kind]) });
const name = { key: 'name', label: 'Name', text: true };
const number = (key, text, min, max, step = 1, hint) => ({ key, label: text, number: true, min, max, step, hint });
export const BUILDING_FIELDS = [
  { key: 'type', label: 'Use', options: options(['office', 'residential', 'retail', 'industrial', 'civic', 'hospital', 'school', 'transport', 'hotel']) },
  { key: 'service', label: 'Emergency service', nullable: true, options: [{ value: 'hospital', label: 'Hospital' }, { value: 'fire', label: 'Fire station' }, { value: 'police', label: 'Police station' }] },
  number('floors', 'Floors', 1, 90), number('width', 'Width (m)', 8, 130, 0.1), number('depth', 'Depth (m)', 8, 130, 0.1), number('efficiency', 'Efficiency', 0.2, 1, 0.01, 'From 0.2 to 1. Demand falls as it rises.'), number('solarKw', 'Solar capacity (kW)', 0, 2000), number('yearBuilt', 'Year built', 1800, 2100),
];
export const EDIT_FIELDS = {
  building: [name, status('building'), ...BUILDING_FIELDS],
  road: [name, status('road'), number('speedLimit', 'Speed limit (km/h)', 10, 110, 5), number('lanes', 'Lanes each way', 1, 4)],
  intersection: [name, status('intersection'), number('cycleSeconds', 'Signal cycle (s)', 40, 180, 5), number('greenShare', 'Green share for the main road', 0.2, 0.8, 0.05)],
  sensor: [name, status('sensor')],
  asset: [name, status('asset'), number('quantity', 'Lamps or green area (m²)', 0, 100000)],
};
export const NAME = name;
export const toBody = (fields, form) => Object.fromEntries(fields.map((f) => [f.key, f.number ? Number(form[f.key]) : f.nullable ? form[f.key] || null : form[f.key]]));
