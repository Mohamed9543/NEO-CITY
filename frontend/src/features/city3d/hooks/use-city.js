import { useMemo } from 'react';
import { useGet } from '@/lib/query.js';
import { useCitySlug } from '@/stores/auth.js';
import { useLive } from '@/stores/live.js';

export const useGeometry = () => useGet(`/cities/${useCitySlug()}/geometry`, null, { staleTime: 10 * 60e3 });

const read = (s) => ({
  ...s,
  roads: Object.fromEntries(s.roads.map(([code, congestion, speed, vehicles, volume]) => [code, { congestion, speed, vehicles, volume }])),
  buildings: Object.fromEntries(s.buildings.map(([code, demandKw, solarKw]) => [code, [demandKw, solarKw]])),
});

// The modelled state now (kept fresh over the socket) or at another moment.
export function useCityState(at) {
  const slug = useCitySlug();
  const query = useGet(`/cities/${slug}/state`, at ? { at: at.toISOString() } : null, { staleTime: at ? 5 * 60e3 : 20e3, refetchInterval: at ? false : 60e3 });
  const liveRoads = useLive((s) => (at ? null : s.roads));
  const telemetry = useLive((s) => (at ? null : s.telemetry));
  const base = useMemo(() => query.data && read(query.data), [query.data]);
  const state = useMemo(() => {
    if (!base || !telemetry || !Object.keys(liveRoads).length || new Date(telemetry.at) < new Date(base.at)) return base;
    return { ...base, at: telemetry.at, weather: telemetry.weather, traffic: telemetry.traffic, energy: { ...base.energy, ...telemetry.energy }, air: { ...base.air, ...telemetry.air }, roads: liveRoads };
  }, [base, telemetry, liveRoads]);
  return { state, query };
}
