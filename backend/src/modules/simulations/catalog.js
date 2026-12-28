// One definition per simulation type: it drives the form in the UI, the API validation and the defaults.
import { z } from 'zod';

const number = (key, label, min, max, step, fallback, unit, help) => ({ key, kind: 'number', label, min, max, step, default: fallback, unit, help });
const roadsField = { key: 'closedRoads', kind: 'roads', label: 'Closed roads', default: [], help: 'Traffic is reassigned around these roads.' };
const hour = (fallback) => number('hour', 'Start hour', 0, 23, 1, fallback, 'h', 'Demand follows the usual pattern for this hour of a weekday.');

export const CATALOG = {
  traffic: {
    label: 'Traffic', version: '1.0.0', method: 'Cell transmission model with signalised junctions and capacity-restrained route choice',
    description: 'Propagates vehicles cell by cell through the road network and shows where queues form.',
    params: [
      number('trafficChange', 'Traffic demand change', -80, 150, 5, 0, '%', 'Scales every trip in the network.'),
      hour(8),
      number('durationMinutes', 'Simulated period', 15, 120, 5, 45, 'min'),
      roadsField,
      { key: 'incidentRoad', kind: 'road', label: 'Incident on road', default: null, help: 'Leave empty for no incident.' },
      number('incidentSeverity', 'Incident capacity loss', 10, 100, 5, 60, '%'),
      number('incidentStart', 'Incident starts after', 0, 110, 5, 10, 'min'),
      number('incidentDuration', 'Incident lasts', 5, 120, 5, 20, 'min'),
      number('cycleSeconds', 'Signal cycle', 40, 160, 5, 80, 's'),
      number('arterialGreen', 'Green share for main roads', 30, 80, 5, 50, '%', 'The rest goes to side streets.'),
    ],
  },
  energy: {
    label: 'Energy', version: '1.0.0', method: 'Hourly building load model with solar, wind and grid balance',
    description: 'Calculates hourly demand for every building against solar, wind and grid supply.',
    params: [
      number('days', 'Simulated period', 1, 14, 1, 3, 'days'),
      { key: 'season', kind: 'select', label: 'Season', default: 'winter', options: [['winter', 'Winter'], ['spring', 'Spring'], ['summer', 'Summer'], ['autumn', 'Autumn']] },
      number('solarAdoption', 'Roofs fitted with solar', 0, 100, 5, 30, '%', 'Share of buildings without panels that receive them.'),
      number('efficiencyGain', 'Building efficiency improvement', 0, 50, 5, 0, '%'),
      number('consumptionCut', 'Behavioural demand reduction', 0, 40, 5, 0, '%'),
      number('windCapacity', 'Wind capacity', 0, 150, 5, 45, 'MW'),
      number('occupancyChange', 'Occupancy change', -50, 50, 5, 0, '%'),
    ],
  },
  pollution: {
    label: 'Pollution', version: '1.0.0', method: 'Two-dimensional advection, diffusion and deposition of PM2.5 on a 48 m grid',
    description: 'Carries traffic and industrial PM2.5 across the city with the wind.',
    params: [
      number('hours', 'Simulated period', 2, 24, 1, 8, 'h'),
      hour(7),
      number('trafficChange', 'Traffic change', -100, 100, 5, 0, '%'),
      number('evShare', 'Electric vehicle share', 0, 100, 5, 10, '%', 'Electric vehicles still emit tyre and brake dust.'),
      number('industryChange', 'Industrial emissions change', -100, 100, 5, 0, '%'),
      number('greenIncrease', 'Extra green cover', 0, 100, 5, 0, '%'),
      number('windSpeed', 'Wind speed', 0.5, 12, 0.5, 2.5, 'm/s'),
      number('windDirection', 'Wind from', 0, 355, 5, 270, '°', '0 is north, 90 is east.'),
      number('mixingHeight', 'Mixing height', 100, 1500, 50, 400, 'm', 'Low values represent a temperature inversion.'),
    ],
  },
  urban_growth: {
    label: 'Urban growth', version: '1.0.0', method: 'Yearly allocation of floor space with a seeded logit choice model',
    description: 'Allocates new residents and jobs to buildings year by year and tracks the pressure on roads and green space.',
    params: [
      number('years', 'Horizon', 1, 30, 1, 15, 'years'),
      number('annualGrowth', 'Annual population growth', -1, 6, 0.25, 2, '%'),
      { key: 'policy', kind: 'select', label: 'Density policy', default: 'balanced', options: [['compact', 'Compact: build near the centre and transit'], ['balanced', 'Balanced'], ['dispersed', 'Dispersed: spread growth evenly']] },
      number('heightLimit', 'Extra height allowed', 0, 300, 10, 60, '%', 'How far a building may grow beyond its height today.'),
      number('greenProtection', 'Green space protected', 0, 100, 5, 80, '%'),
      number('roadInvestment', 'Annual road capacity growth', 0, 5, 0.25, 0.5, '%'),
    ],
  },
  evacuation: {
    label: 'Emergency evacuation', version: '1.0.0', method: 'Pedestrian cell transmission model with periodically updated shortest routes',
    description: 'Moves people on foot out of a hazard zone and finds the bottlenecks. For planning education only, not a certified emergency tool.',
    params: [
      { key: 'district', kind: 'district', label: 'Hazard centred on', default: 'DT' },
      number('radius', 'Hazard radius', 150, 700, 10, 320, 'm'),
      hour(14),
      number('populationFactor', 'Population present', 10, 200, 10, 100, '%'),
      number('responseDelay', 'Average time to start walking', 0, 30, 1, 5, 'min'),
      number('walkingSpeed', 'Free walking speed', 0.5, 1.8, 0.05, 1.3, 'm/s'),
      number('roadwayShare', 'Roadway open to pedestrians', 0, 100, 10, 50, '%', 'Pavements are always open.'),
      roadsField,
    ],
  },
};
export const TYPES = Object.keys(CATALOG);

const roadCode = z.string().regex(/^RD-\d{3,}$/, 'Unknown road');
const field = (p) => {
  if (p.kind === 'number') return z.number(`${p.label} must be a number.`).min(p.min, `${p.label} must be at least ${p.min}.`).max(p.max, `${p.label} must be at most ${p.max}.`).default(p.default);
  if (p.kind === 'select') return z.enum(p.options.map(([value]) => value)).default(p.default);
  if (p.kind === 'district') return z.string().regex(/^[A-Z]{2}$/).default(p.default);
  if (p.kind === 'road') return roadCode.nullable().default(p.default);
  return z.array(roadCode).max(20, 'Close at most 20 roads.').default(p.default);
};
const schemas = Object.fromEntries(TYPES.map((type) => [type, z.strictObject(Object.fromEntries(CATALOG[type].params.map((p) => [p.key, field(p)])))]));
export const parseParams = (type, params) => schemas[type].safeParse(params ?? {});
