import { Pause, Play } from 'lucide-react';
import { useEffect } from 'react';
import { Badge } from '@/components/ui/badge.jsx';
import { Button, IconButton } from '@/components/ui/button.jsx';
import { Slider } from '@/components/ui/controls.jsx';
import { useCity3d } from '@/features/city3d/store.js';

export const hourLabel = (h) => { const m = Math.round((h % 24) * 60) % 1440; return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };

// Drives the light and the modelled data together. Live follows the city's own clock.
export function TimeBar({ hour, pending }) {
  const { live, playing } = useCity3d((s) => s.clock);
  const setClock = useCity3d((s) => s.setClock);
  useEffect(() => {
    if (!playing) return undefined;
    const t = setInterval(() => { const c = useCity3d.getState().clock; setClock({ hour: (c.hour + 0.05) % 24 }); }, 100);
    return () => clearInterval(t);
  }, [playing, setClock]);
  return (
    <div className="flex items-center gap-3 rounded-lg border border-line-strong bg-panel/95 py-1.5 pr-4 pl-1.5">
      <IconButton label={playing ? 'Pause the day' : 'Play the day'} icon={playing ? Pause : Play} size="icon-sm" onClick={() => setClock({ playing: !playing, live: false, hour })} />
      <output className="num w-11 text-lg font-semibold" aria-live="off">{hourLabel(hour)}</output>
      <div className="relative min-w-24 flex-1">
        <Slider label="Time of day" min={0} max={23.5} step={0.5} value={Math.min(23.5, hour)} onChange={(h) => setClock({ hour: h, live: false, playing: false })} format={hourLabel} />
      </div>
      <Button size="sm" variant="ghost" aria-pressed={live} onClick={() => setClock({ live: true, playing: false })}>{live ? <Badge tone="success">Live</Badge> : 'Go live'}</Button>
      <span className="sr-only" role="status">{pending ? 'Loading the model for this time' : ''}</span>
    </div>
  );
}
