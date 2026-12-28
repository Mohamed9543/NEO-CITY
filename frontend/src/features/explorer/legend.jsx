import { CongestionLegend, RampLegend } from '@/components/city/city-map.jsx';
import { num } from '@/lib/format.js';

const Key = ({ color, children }) => <li className="flex items-center gap-2"><span className="size-2.5 rounded-xs" style={{ background: color }} aria-hidden />{children}</li>;

export function Legend({ kind, high, field }) {
  if (!kind) return null;
  return (
    <div className="w-60 rounded-lg border border-line-strong bg-panel/95 px-3 py-2.5">
      {kind === 'traffic' && <CongestionLegend />}
      {kind === 'energy' && <RampLegend ramp="energy" title="Demand per floor area, W/m²" low="0" high={`${num(high)} and above`} />}
      {kind === 'pollution' && field && <RampLegend ramp="pollution" title="PM2.5 between districts, µg/m³" low={num(field.low, 1)} high={num(field.high, 1)} />}
      {kind === 'infrastructure' && <ul className="grid grid-cols-2 gap-x-3 gap-y-1 text-sm"><Key color="#3a78a8">Public facility</Key><Key color="#25344a">In service</Key><Key color="#ffb547">Maintenance</Key><Key color="#ff5268">Closed</Key></ul>}
    </div>
  );
}
