import { Link } from 'react-router-dom';
import { cn } from '@/lib/cn.js';
import { Badge } from './ui/badge.jsx';
import { Skeleton } from './ui/states.jsx';

// The headline indicators of a page as one instrument strip rather than a row of separate cards.
// Cells grow, so a last row with fewer cells still fills the strip: 5 become 3 + 2, 7 become 4 + 3.
const cellWidth = (n) => cn('basis-[45%]', n <= 4 ? 'md:basis-0' : n < 7 ? 'md:basis-[30%] xl:basis-0' : 'md:basis-[22%]', n === 7 && 'xl:basis-36', n === 8 && 'min-[110rem]:basis-0');

export function ReadoutStrip({ label, items, loading, className }) {
  return (
    <dl aria-label={label} aria-busy={loading} className={cn('flex flex-wrap gap-px overflow-hidden rounded-lg border bg-line', className)}>
      {items.map((item) => <Readout key={item.label} className={cellWidth(items.length)} loading={loading} {...item} />)}
    </dl>
  );
}

function Readout({ label, value, unit, note, tone, to, loading, className }) {
  return (
    <div className={cn('relative min-w-0 grow bg-panel px-4 py-3', className)}>
      <dt className="truncate text-sm text-muted">{to ? <Link to={to} className="after:absolute after:inset-0 hover:text-text">{label}</Link> : label}</dt>
      <dd className="mt-0.5">
        {loading ? <Skeleton className="my-1 h-7 w-20" /> : <span className="num text-2xl leading-8 font-semibold tracking-tight">{value}{unit && <span className="ml-1 text-base font-normal tracking-normal text-muted">{unit}</span>}</span>}
        <span className="block min-h-5 text-sm text-pretty text-muted">{!loading && (tone && note ? <Badge tone={tone}>{note}</Badge> : note)}</span>
      </dd>
    </div>
  );
}
