import { useMemo, useState } from 'react';
import { CityMap } from '@/components/city/city-map.jsx';
import { PATHS } from '@/components/city/object-details.jsx';
import { Button } from '@/components/ui/button.jsx';
import { Dialog } from '@/components/ui/overlay.jsx';
import { Skeleton } from '@/components/ui/states.jsx';
import { useGeometry } from '@/features/city3d/hooks/use-city.js';
import { api } from '@/lib/api.js';
import { SENSOR_LABELS } from '@/lib/domain.js';
import { useSend } from '@/lib/query.js';
import { BUILDING_FIELDS, NAME, REFRESH, toBody } from './fields.js';
import { FormField } from './form-field.jsx';

const START = {
  building: { name: '', type: 'office', service: '', floors: 8, width: 24, depth: 20, efficiency: 0.8, solarKw: 0, yearBuilt: new Date().getFullYear() },
  sensor: { name: '', type: 'air' }, road: { name: '', kind: 'local', from: '', to: '' },
};
const HINTS = {
  building: 'Click the map to choose the position. It must be a free plot.', sensor: 'Click the map to choose the position.',
  road: 'A segment joins two intersections that are at most 400 m apart.',
};

export function CreateDialog({ kind, onClose, onCreated }) {
  const { data: city } = useGeometry();
  const [form, setForm] = useState(START[kind]);
  const [point, setPoint] = useState(null);
  const junctions = useMemo(() => city?.intersections.map((n) => ({ value: n.code, label: `${n.name}, ${n.code}` })).sort((a, b) => a.label.localeCompare(b.label)) ?? [], [city]);
  const fields = {
    building: [NAME, ...BUILDING_FIELDS],
    sensor: [NAME, { key: 'type', label: 'Measures', options: ['air', 'weather', 'noise', 'water'].map((value) => ({ value, label: SENSOR_LABELS[value] })) }],
    road: [NAME, { key: 'from', label: 'From', options: junctions, nullable: true }, { key: 'to', label: 'To', options: junctions, nullable: true }, { key: 'kind', label: 'Class', options: [{ value: 'local', label: 'Local' }, { value: 'arterial', label: 'Arterial' }] }],
  }[kind];
  const save = useSend(() => api.post(PATHS[kind], { ...toBody(fields, form), ...point }), { refresh: REFRESH, success: (r) => `${r.name} is added`, onSuccess: onCreated, onError: () => {} });
  const errors = save.error?.fields ?? {};
  const placed = kind === 'road' ? form.from && form.to : point;
  const ends = kind === 'road' && city ? [form.from, form.to].map((code) => city.intersections.find((n) => n.code === code)) : [];
  return (
    <Dialog open onOpenChange={onClose} title={`Add a ${kind}`} description={HINTS[kind]} className="w-[min(46rem,calc(100vw-2rem))]"
      actions={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button type="submit" form="create" variant="primary" disabled={!placed} busy={save.isPending}>Add {kind}</Button></>}>
      <form id="create" className="grid gap-4 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <div className="grid grid-cols-2 content-start gap-3">{fields.map((f) => <FormField key={f.key} field={f} value={form[f.key]} error={errors[f.key]} onChange={(v) => setForm({ ...form, [f.key]: v })} />)}</div>
        <div className="grid content-start gap-3">
          {city ? <CityMap city={city} className="aspect-square rounded-md border" label="Position" onPoint={kind === 'road' ? undefined : setPoint} point={point}>{ends[0] && ends[1] && <line x1={ends[0].x} y1={ends[0].z} x2={ends[1].x} y2={ends[1].z} stroke="var(--color-primary)" strokeWidth="12" strokeLinecap="round" />}</CityMap> : <Skeleton className="aspect-square" />}
          {kind !== 'road' && (
            <div className="grid grid-cols-2 gap-3">
              {['x', 'z'].map((axis) => <FormField key={axis} field={{ key: axis, label: axis === 'x' ? 'East (m)' : 'South (m)', number: true, step: 1 }} value={point?.[axis] ?? ''} error={errors[axis]} onChange={(v) => setPoint({ x: 0, z: 0, ...point, [axis]: Number(v) })} />)}
            </div>
          )}
        </div>
        {save.isError && !Object.keys(errors).length && <p role="alert" className="text-sm text-[#ff8a99] sm:col-span-2">{save.error.message}</p>}
      </form>
    </Dialog>
  );
}
