// Writes the generated city as the simulation test fixture and as the landing page's hero model.
import { mkdirSync, writeFileSync } from 'node:fs';
import { generateCity } from '../backend/src/city/generator.js';
import { indexCity } from '../backend/src/city/model.js';

const city = indexCity({ ...generateCity('neo-city-1'), utcOffsetMinutes: 60 });
const write = (path, data) => {
  const target = new URL(path, import.meta.url);
  mkdirSync(new URL('.', target), { recursive: true });
  writeFileSync(target, JSON.stringify(data));
  console.log(`${path} ${(JSON.stringify(data).length / 1024).toFixed(0)} KB`);
};

if (!process.argv.includes('--hero-only')) {
  // The service module validates its environment on import; these values are never used here.
  for (const key of ['ACCESS_TOKEN_SECRET', 'CSRF_SECRET', 'SIM_SERVICE_TOKEN']) process.env[key] ??= 'x'.repeat(48);
  process.env.DATA_ENCRYPTION_KEY ??= '0'.repeat(64);
  const { buildSnapshot } = await import('../backend/src/modules/simulations/simulations.service.js');
  write('../simulation-service/app/tests/city.json', buildSnapshot(city, 8));
}
const { seed, bounds, river, rail, districts, blocks, roads, intersections, buildings, assets } = city;
write('../frontend/public/hero-city.json', { seed, bounds, river, rail, districts, blocks, roads, intersections, buildings, assets, sensors: [] });
process.exit(0);
