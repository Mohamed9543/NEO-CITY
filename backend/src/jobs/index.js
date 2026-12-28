import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { getSettings, settingsEvents } from '../modules/administration/settings.js';
import { evaluateAlerts } from '../modules/alerts/alerts.service.js';
import { broadcast } from '../sockets/index.js';
import { backfillReadings, backfillRecords, recordReadings } from './recorder.js';

// Runs `work` on an interval, never overlapping itself; one failure does not stop the next run.
function every(name, seconds, work) {
  let timer;
  const run = async () => {
    try {
      await work();
    } catch (error) {
      logger.error({ job: name, err: error }, 'job failed');
    }
    if (timer !== null) timer = setTimeout(run, seconds * 1000);
  };
  timer = setTimeout(run, seconds * 1000);
  return () => { clearTimeout(timer); timer = null; };
}

export async function startJobs(io) {
  let stops = [];
  const schedule = (settings) => {
    stops.forEach((stop) => stop());
    stops = [every('broadcast', settings.broadcastSeconds, () => broadcast(io))];
    if (!env.JOBS_ENABLED) return; // run writers on one instance only
    stops.push(every('readings', settings.readingSeconds, () => recordReadings()));
    stops.push(every('records', 300, () => backfillRecords()));
    if (settings.alertsEnabled) stops.push(every('alerts', 20, () => evaluateAlerts()));
  };
  if (env.JOBS_ENABLED) {
    const hours = await backfillRecords();
    const readings = await backfillReadings();
    if (hours || readings) logger.info({ hours, readings }, 'history backfilled');
  }
  const onChange = (settings) => schedule(settings);
  settingsEvents.on('changed', onChange);
  schedule(await getSettings());
  return () => { settingsEvents.off('changed', onChange); stops.forEach((stop) => stop()); };
}
