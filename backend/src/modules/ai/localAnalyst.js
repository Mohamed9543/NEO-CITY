// Demo mode for NEO AI: matches the question to an analysis and writes the answer from tool results.
// It is not a language model, and the interface says so.
const pct = (v, d = 0) => `${(v * 100).toFixed(d)}%`;
const n = (v, d = 0) => Number(v).toLocaleString('en-GB', { maximumFractionDigits: d });
const top = (rows, key) => [...rows].sort((a, b) => b[key] - a[key]);
const list = (items) => items.map((i) => `- ${i}`).join('\n');

const change = (s) => {
  if (s.baseline === null || s.baseline === undefined) return `${s.label}: ${n(s.scenario, 2)} ${s.unit ?? ''}`.trim();
  const delta = s.baseline && !s.unit?.startsWith('%') ? ` (${s.scenario >= s.baseline ? '+' : ''}${(((s.scenario - s.baseline) / Math.abs(s.baseline)) * 100).toFixed(1)}%)` : '';
  return `${s.label}: ${n(s.baseline, 2)} to ${n(s.scenario, 2)} ${s.unit ?? ''}${delta}`.trim();
};

const INTENTS = [
  {
    match: /(what happens|what if|simulate|increase|increases|decrease|drops?|rises?|closed?|closing).*(traffic|vehicles|cars|road|rd-)|(traffic|vehicles|cars).*(increase|decrease|drops?|rises?)/i,
    async run(question, call) {
      const amount = Number(question.match(/(-?\d+(?:\.\d+)?)\s*(?:%|percent)/i)?.[1] ?? 0);
      const falls = /decrease|drop|less|fewer|fall|reduc/i.test(question);
      const closedRoads = [...new Set((question.match(/RD-\d{3,}/gi) ?? []).map((c) => c.toUpperCase()))].slice(0, 5);
      const trafficChange = Math.max(-80, Math.min(150, falls ? -Math.abs(amount) : amount));
      if (!trafficChange && !closedRoads.length) return 'Tell me how much traffic should change, for example "What happens if traffic increases by 20%?", or name a road to close such as RD-045.';
      const result = await call('run_traffic_what_if', { trafficChange, closedRoads });
      if (!result) return 'Running a simulation needs the Urban Analyst role. You can still open completed scenarios in the Simulation Center.';
      if (result.status !== 'completed') return `The simulation did not finish: ${result.error ?? result.status}.`;
      return `I ran a 30-minute morning-peak simulation (${result.code}).\n\n${list(result.summary.map(change))}\n\nOpen it in the Simulation Center to see where the queues form.`;
    },
  },
  {
    match: /compare|difference between|versus|\bvs\b/i,
    async run(question, call) {
      const all = await call('list_simulations', {});
      const codes = (question.match(/SIM-[0-9A-F]{6}/gi) ?? []).map((c) => c.toUpperCase());
      const chosen = codes.length >= 2 ? all.filter((s) => codes.includes(s.code)) : all.filter((s) => s.type === all[0]?.type);
      const [a, b] = chosen;
      if (!a || !b) return 'I need two completed simulations of the same type. Run them in the Simulation Center, then ask again with their codes, for example "Compare SIM-0A12BC and SIM-9F33D1".';
      if (a.type !== b.type) return 'Those two simulations are of different types, so their results cannot be compared directly.';
      const rows = a.summary.map((s) => {
        const other = b.summary.find((x) => x.key === s.key);
        return `${s.label}: ${n(s.scenario, 2)} against ${n(other?.scenario ?? 0, 2)} ${s.unit ?? ''}`.trim();
      });
      return `"${a.name}" (${a.code}) against "${b.name}" (${b.code}):\n\n${list(rows)}`;
    },
  },
  {
    match: /unusual|anomal|strange|outlier|odd|abnormal/i,
    async run(_q, call) {
      const found = (await Promise.all(['traffic', 'energy', 'environment'].map((domain) => call('find_anomalies', { domain, days: 7 })))).flat();
      if (!found.length) return 'Nothing in the past week departed far from its usual level for the time of day.';
      return `These hours stood out most against each district's own usual level:\n\n${list(top(found.map((f) => ({ ...f, size: Math.abs(f.score) })), 'size').slice(0, 6).map((f) => `${f.district}, ${new Date(f.at).toISOString().slice(0, 16).replace('T', ' ')} UTC: ${f.metric} was ${n(f.value, 2)}, usually ${n(f.usual, 2)}`))}\n\nWeekends often appear here because the comparison mixes weekdays and weekends.`;
    },
  },
  {
    match: /alert|incident|warning|critical/i,
    async run(_q, call) {
      const alerts = await call('get_alerts', {});
      if (!alerts.length) return 'There are no unresolved alerts.';
      return `There are ${alerts.length} unresolved alerts. The most severe are:\n\n${list(alerts.slice(0, 6).map((a) => `${a.severity}: ${a.title}. ${a.message ?? ''}`))}`;
    },
  },
  {
    match: /energy|electric|consumption|power|solar|renewable|emission/i,
    async run(question, call) {
      const [state, history] = await Promise.all([call('get_current_state', {}), call('get_history', { domain: 'energy', days: 7 })]);
      const [first, second] = top(history.districts, 'demandKwh');
      const base = `Over the past week the city used ${n(history.total.demandKwh / 1000)} MWh, ${pct(history.total.renewableRatio)} of it renewable. ${first.district} used the most (${n(first.demandKwh / 1000)} MWh), followed by ${second.district} (${n(second.demandKwh / 1000)} MWh). Demand right now is ${n(state.city.demandKw / 1000, 1)} MW.`;
      if (!/reduce|lower|cut|save|improve|how can/i.test(question)) return base;
      return `${base}\n\nWhere to act first:\n\n${list([`Retrofit buildings in ${first.district}. Demand falls in proportion to efficiency, so the largest consumer gives the largest saving.`, 'Fit solar on the large flat roofs in the Industrial District, where daytime demand matches solar output.', 'Trim base load outside working hours. Office demand does not fall to zero at night in this model.'])}\n\nTest each one as an Energy simulation before deciding.`;
    },
  },
  {
    match: /air|pollution|aqi|pm2|pm10|environment|noise|emission|smog/i,
    async run(_q, call) {
      const history = await call('get_history', { domain: 'environment', days: 7 });
      const [worst] = top(history.districts, 'aqi');
      const best = top(history.districts, 'aqi').at(-1);
      const trend = history.previous ? history.total.pm25 - history.previous.pm25 : 0;
      return `Average AQI over the past week was ${n(history.total.aqi)} with PM2.5 at ${n(history.total.pm25, 1)} µg/m³, ${Math.abs(trend) < 0.3 ? 'about the same as' : trend > 0 ? `${trend.toFixed(1)} higher than` : `${Math.abs(trend).toFixed(1)} lower than`} the week before.\n\n${list([`Highest: ${worst.district}, AQI ${n(worst.aqi)}, noise ${n(worst.noise, 1)} dB`, `Lowest: ${best.district}, AQI ${n(best.aqi)}, noise ${n(best.noise, 1)} dB`])}\n\nTraffic volume and light wind are the main drivers in this model.`;
    },
  },
  {
    match: /traffic|congest|road|vehicle|speed|busy|jam/i,
    async run(_q, call) {
      const [state, history] = await Promise.all([call('get_current_state', {}), call('get_history', { domain: 'traffic', days: 7 })]);
      const [now] = top(state.traffic, 'congestion');
      const [week] = top(history.districts, 'congestion');
      return `${now.district} is the most congested district right now at ${pct(now.congestion)}, with traffic averaging ${n(now.averageSpeed)} km/h. Over the past week it was ${week.district} at ${pct(week.congestion)}.\n\nThe slowest roads at the moment:\n\n${list(state.mostCongestedRoads.slice(0, 4).map((r) => `${r.name} (${r.code}), ${r.district}: ${n(r.speed)} km/h, ${pct(r.congestion)} congested`))}`;
    },
  },
  {
    match: /summar|overview|status|report|how is|today/i,
    async run(_q, call) {
      const state = await call('get_current_state', {});
      const alerts = await call('get_alerts', {});
      return `Right now:\n\n${list([`Traffic: ${n(state.city.activeVehicles)} vehicles at ${n(state.city.averageSpeed)} km/h, ${pct(state.city.congestion)} congested`, `Energy: ${n(state.city.demandKw / 1000, 1)} MW, ${pct(state.city.renewableRatio)} renewable`, `Air: AQI ${state.city.aqi}`, `Weather: ${state.weather.temperature} °C, wind ${state.weather.windSpeed} m/s`, `Unresolved alerts: ${alerts?.length ?? 0}`])}`;
    },
  },
];

export async function analyseLocally({ messages, tools }) {
  const question = messages.at(-1).content;
  const toolsUsed = new Set();
  const call = async (name, input) => {
    const tool = tools.find((t) => t.name === name);
    if (!tool) return null; // the caller's role does not include it
    toolsUsed.add(name);
    return tool.run(input);
  };
  const intent = INTENTS.find((i) => i.match.test(question));
  const text = intent
    ? await intent.run(question, call)
    : 'I can answer questions about traffic, energy, air quality, alerts, unusual patterns and simulations. Try "Which district has the highest congestion?" or "What happens if traffic increases by 20%?".';
  return { text, model: 'rule-based', toolsUsed: [...toolsUsed] };
}
