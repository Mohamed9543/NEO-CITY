import { MonitorX } from 'lucide-react';
import { Component, lazy, Suspense, useState } from 'react';
import { CityMap } from '@/components/city/city-map.jsx';
import { Button } from '@/components/ui/button.jsx';
import { Mark } from '@/components/brand.jsx';
import { cn } from '@/lib/cn.js';
import { webglAvailable } from './performance/quality.js';

const CityCanvas = lazy(() => import('./scene/city-canvas.jsx'));

class Boundary extends Component {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error) { console.error(error); }
  render() { return this.state.failed ? this.props.fallback(() => this.setState({ failed: false })) : this.props.children; }
}

const Building = () => <div className="absolute inset-0 grid place-items-center bg-bg" role="status"><div className="grid justify-items-center gap-3 text-muted"><Mark className="size-10 animate-skeleton" />Building the city</div></div>;

// The 3D city, or the 2D plan with the same colours and the same selection when the device has no WebGL.
export function CityView({ className, city, paint, selected, onPick, notice = true, onReady, ...props }) {
  const [ready, setReady] = useState(false);
  const plan = (retry) => (
    <div className={cn('relative', className)}>
      <CityMap city={city} roads={paint?.roads} buildings={paint?.buildings} sensors={props.layers?.sensors ? city.sensors : undefined} selected={selected} onSelect={onPick} controls="bottom-20 sm:bottom-3" className="absolute inset-0" />
      {notice && <div className="absolute top-14 left-3 flex max-w-88 items-center gap-3 rounded-md border border-line-strong bg-panel/95 px-3 py-2 text-sm"><MonitorX className="size-4 shrink-0 text-warning" aria-hidden /><p>3D is not available on this device, so you are seeing the plan. Everything stays selectable.</p>{retry && <Button size="sm" onClick={retry}>Retry 3D</Button>}</div>}
    </div>
  );
  if (!webglAvailable()) return plan();
  return (
    <Boundary fallback={plan}>
      <div className={cn('relative overflow-hidden bg-bg', className)}>
        <Suspense fallback={null}><CityCanvas city={city} paint={paint} selected={selected} onPick={onPick} onReady={() => { setReady(true); onReady?.(); }} className="absolute inset-0" {...props} /></Suspense>
        {!ready && <Building />}
      </div>
    </Boundary>
  );
}
