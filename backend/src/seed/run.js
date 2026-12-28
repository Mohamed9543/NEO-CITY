import { connectDatabase, disconnectDatabase } from '../config/database.js';
import { seedCity, seedSimulations, seedUsers } from './seed.js';

const reset = process.argv.includes('--reset');
await connectDatabase();
console.time('seed');
const created = await seedCity({ reset });
const accounts = await seedUsers();
const samples = await seedSimulations();
console.timeEnd('seed');
console.log(created ? 'City generated.' : 'A city already exists. Use "npm run seed -- --reset" to rebuild it (this deletes city edits, telemetry, alerts and simulations).');
console.log(samples === null ? 'Sample simulations skipped: the simulation service is not running. Start it and seed again to add them.' : `Sample simulations added: ${samples}.`);
console.log(`Accounts (password: SEED_PASSWORD in .env):\n  ${accounts.join('\n  ')}`);
await disconnectDatabase();
