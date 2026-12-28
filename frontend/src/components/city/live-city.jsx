import { Maximize2 } from 'lucide-react';
import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button.jsx';
import { ErrorState, Skeleton } from '@/components/ui/states.jsx';
import { CityView } from '@/features/city3d/index.jsx';
import { useCityState, useGeometry } from '@/features/city3d/hooks/use-city.js';
import { districtField, energyPaint, roadPaint } from '@/features/city3d/layers/overlays.js';
import { dayOfYear } from '@/features/city3d/lighting/sun.js';
import { cn } from '@/lib/cn.js';
import { cityHour } from '@/lib/format.js';
import { useAuth } from '@/stores/auth.js';
import { CongestionLegend, RampLegend } from './city-map.jsx';

const LAYERS = { buildings: true, roads: true, traffic: true, green: true };
const HOME = { azimuth: 0.55, polar: 1.12, distance: 1050 };

// The city as it is now, for dashboards. `view` picks what is painted on it. The full tool is the explorer.
export function LiveCity({ view = 'real', className, home = HOME, selected, onPick }) {
  const geometry = useGeometry();
  const { state } = useCityState();
  const prefs = useAuth((s) => s.user.preferences);
  const city = geometry.data;
  const paint = useMemo(() => {
    if (!city || !state) return {};
    if (view === 'traffic') return { paint: { roads: roadPaint(state.roads, 1) } };
    if (view === 'energy') { const e = energyPaint(city, state.buildings, 1); return { paint: { buildings: e.colors }, high: e.high }; }
    if (view === 'pollution') return { field: districtField(city, state.districts) };
    return {};
  }, [city, state, view]);
  if (geometry.isError && !city) return <ErrorState error={geometry.error} onRetry={geometry.refetch} className={className} />;
  if (!city) return <Skeleton className={cn('rounded-none', className)} />;
  return (
    <div className={cn('relative', className)}>
      <CityView city={city} states={state?.roads} layers={view === 'energy' ? { ...LAYERS, energy: true } : LAYERS} paint={paint.paint} field={paint.field} analysis={view !== 'real'} hour={cityHour(state?.at)} dayOfYear={dayOfYear(new Date())} weather={state?.weather} orbit={!onPick} home={home} camera={onPick ? CAMERA : undefined} selected={selected} onPick={onPick} quality={prefs.graphics === 'auto' ? 'auto' : prefs.graphics} reducedMotion={prefs.reducedMotion} notice={false} className="absolute inset-0" />
      {view !== 'real' && (
        <div className="absolute bottom-3 left-3 w-60 rounded-md border border-line-strong bg-panel/95 px-3 py-2">
          {view === 'traffic' && <CongestionLegend />}
          {view === 'energy' && <RampLegend ramp="energy" title="Demand per floor area, W/m²" low="0" high={`${Math.round(paint.high ?? 0)} and above`} />}
          {view === 'pollution' && <RampLegend ramp="pollution" title="PM2.5 between districts, µg/m³" low="0" high={String(Math.round(paint.field?.high ?? 30))} />}
        </div>
      )}
      <Button asChild size="sm" className="absolute top-3 right-3 bg-panel"><Link to="/app/city"><Maximize2 aria-hidden />Open explorer</Link></Button>
    </div>
  );
}
const CAMERA = { view: 'orbit', nonce: 0 };
