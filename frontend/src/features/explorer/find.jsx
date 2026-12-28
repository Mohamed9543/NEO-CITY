import { Building2, Radio, Route, TrafficCone } from 'lucide-react';
import { useDeferredValue, useMemo, useState } from 'react';
import { SearchInput } from '@/components/ui/field.jsx';
import { districtName } from '@/lib/domain.js';

const ICONS = { building: Building2, road: Route, intersection: TrafficCone, sensor: Radio };

// Searches the geometry that is already loaded, so results are immediate.
export function FindObject({ city, onOpen }) {
  const [text, setText] = useState('');
  const query = useDeferredValue(text.trim().toLowerCase());
  const results = useMemo(() => {
    if (query.length < 2) return [];
    const all = [['building', city.buildings], ['road', city.roads], ['intersection', city.intersections], ['sensor', city.sensors]];
    return all.flatMap(([kind, list]) => list.filter((x) => x.name.toLowerCase().includes(query) || x.code.toLowerCase().includes(query)).map((x) => ({ kind, ...x }))).sort((a, b) => a.name.toLowerCase().indexOf(query) - b.name.toLowerCase().indexOf(query)).slice(0, 8);
  }, [city, query]);
  const open = (r) => { onOpen({ kind: r.kind, code: r.code }); setText(''); };
  return (
    <form role="search" className="relative" onSubmit={(e) => { e.preventDefault(); if (results[0]) open(results[0]); }}>
      <SearchInput label="Find a building, road or sensor" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Escape' && setText('')} />
      {query.length >= 2 && (
        <ul aria-label="Results" className="absolute inset-x-0 top-full z-20 mt-1 animate-pop rounded-lg border border-line-strong bg-surface p-1 shadow-pop">
          {results.map((r) => { const Icon = ICONS[r.kind]; return <li key={r.code}><button type="button" onClick={() => open(r)} className="flex w-full items-center gap-2.5 rounded-sm px-2 py-1.5 text-left hover:bg-raised focus-visible:bg-raised"><Icon className="size-4 shrink-0 text-muted" aria-hidden /><span className="min-w-0"><span className="block truncate font-medium">{r.name}</span><span className="block text-xs text-muted">{r.code}, {districtName(r.district)}</span></span></button></li>; })}
          {!results.length && <li className="px-2 py-2 text-sm text-muted" role="status">Nothing matches “{text}”.</li>}
        </ul>
      )}
    </form>
  );
}
