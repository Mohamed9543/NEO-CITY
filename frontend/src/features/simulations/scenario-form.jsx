import { Play, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button.jsx';
import { Slider } from '@/components/ui/controls.jsx';
import { Field, Input, Select } from '@/components/ui/field.jsx';
import { Loaded, SkeletonRows } from '@/components/ui/states.jsx';
import { useGeometry } from '@/features/city3d/hooks/use-city.js';
import { api } from '@/lib/api.js';
import { DISTRICT_OPTIONS } from '@/lib/domain.js';
import { ago, num } from '@/lib/format.js';
import { useGet, useSend } from '@/lib/query.js';
import { useCan } from '@/stores/auth.js';
import { figure, mainResult } from './outcome.jsx';

export const defaults = (type) => Object.fromEntries(type.params.map((p) => [p.key, p.default]));
const digits = (step) => (Number.isInteger(step) ? 0 : 1);

// The API describes every parameter, so one form serves the five engines and the shortcuts on the topic pages.
export function ParamField({ param: p, value, onChange, error, roads }) {
  if (p.kind === 'number') {
    const text = `${num(value, digits(p.step))}${p.unit === '%' ? '%' : ` ${p.unit ?? ''}`}`.trim();
    return (
      <div className="grid content-start gap-1">
        <div className="flex items-baseline justify-between gap-3"><span className="text-sm font-medium">{p.label}</span><output className="num font-medium">{text}</output></div>
        <Slider label={p.label} min={p.min} max={p.max} step={p.step} value={value} onChange={onChange} format={() => text} />
        {(error || p.help) && <p className={error ? 'text-sm text-[#ff8a99]' : 'text-sm text-muted'} role={error ? 'alert' : undefined}>{error || p.help}</p>}
      </div>
    );
  }
  if (p.kind === 'roads') {
    return (
      <Field label={p.label} hint={p.help} error={error}>
        {(field) => (
          <div className="grid gap-2">
            <Select {...field} placeholder={value.length >= 10 ? 'Ten roads at most' : 'Add a road'} disabled={value.length >= 10} options={roads.filter((r) => !value.includes(r.value))} value="" onChange={(code) => code && onChange([...value, code])} />
            {value.length > 0 && <ul className="flex flex-wrap gap-1.5">{value.map((code) => <li key={code}><button type="button" onClick={() => onChange(value.filter((c) => c !== code))} aria-label={`Remove ${code}`} className="num flex h-7 items-center gap-1 rounded-sm border border-line-strong bg-raised pr-1.5 pl-2 text-sm hover:border-danger">{roads.find((r) => r.value === code)?.label ?? code}<X className="size-3.5" aria-hidden /></button></li>)}</ul>}
          </div>
        )}
      </Field>
    );
  }
  const options = p.kind === 'select' ? p.options.map(([v, l]) => ({ value: v, label: l })) : p.kind === 'district' ? DISTRICT_OPTIONS : roads;
  return <Field label={p.label} hint={p.help} error={error}>{(field) => <Select {...field} placeholder={p.kind === 'road' ? 'None' : undefined} options={options} value={value ?? ''} onChange={(v) => onChange(v || null)} />}</Field>;
}

export function useRoadOptions() {
  const { data } = useGeometry();
  return useMemo(() => data?.roads.map((r) => ({ value: r.code, label: `${r.name}, ${r.code}` })).sort((a, b) => a.label.localeCompare(b.label)) ?? [], [data]);
}

function Form({ type, only, preset, name: initialName, columns }) {
  const navigate = useNavigate();
  const roads = useRoadOptions();
  const shown = type.params.filter((p) => !only || only.includes(p.key));
  const [params, setParams] = useState(() => ({ ...defaults(type), ...preset }));
  const [name, setName] = useState(initialName ?? '');
  const [errors, setErrors] = useState({});
  const run = useSend(async () => {
    const { data } = await api.post('/simulations', { type: type.type, name: name.trim() || `${type.label} scenario`, params });
    await api.post(`/simulations/${data.id}/start`, {});
    return { data };
  }, { refresh: ['/simulations'], onSuccess: (s) => navigate(`/app/simulations/${s.code}`), onError: (e) => setErrors(e.fields ? Object.fromEntries(Object.entries(e.fields).map(([k, v]) => [k.replace(/^params\./, ''), v])) : { form: e.message }) });
  return (
    <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); setErrors({}); run.mutate(); }}>
      <div className={columns ? 'grid gap-x-8 gap-y-5 md:grid-cols-2' : 'grid gap-4'}>
        {!only && <Field label="Scenario name" error={errors.name} className={columns ? 'md:col-span-2' : undefined}>{(field) => <Input {...field} value={name} maxLength={80} placeholder={`${type.label} scenario`} onChange={(e) => setName(e.target.value)} />}</Field>}
        {shown.map((p) => <ParamField key={p.key} param={p} roads={roads} value={params[p.key]} error={errors[p.key]} onChange={(v) => setParams((s) => ({ ...s, [p.key]: v }))} />)}
      </div>
      {errors.form && <p role="alert" className="text-sm text-[#ff8a99]">{errors.form}</p>}
      <div className="flex flex-wrap items-center gap-3"><Button type="submit" variant="primary" busy={run.isPending}><Play aria-hidden />Run scenario</Button><p className="text-sm text-muted">Compared with the same period without changes.</p></div>
    </form>
  );
}

const resultLine = (run) => { const r = mainResult(run.summary); return r ? `${r.label}: ${figure(r.baseline)} to ${figure(r.scenario)} ${r.unit}` : ago(run.finishedAt); };

// What a viewer sees instead of the form: the finished runs they may open.
function RecentRuns({ type }) {
  const query = useGet('/simulations', { type, status: 'completed', limit: 4 });
  return (
    <div className="grid gap-3">
      <p className="text-muted">Analysts and administrators can run new scenarios. You can open the finished ones.</p>
      <Loaded query={query} empty={<p>No finished runs yet.</p>}>
        {(runs) => <ul className="-mx-2 grid">{runs.map((r) => <li key={r.id}><Link to={`/app/simulations/${r.code}`} className="block rounded-md px-2 py-2 hover:bg-surface"><span className="block truncate font-medium">{r.name}</span><span className="block truncate text-sm text-muted">{resultLine(r)}</span></Link></li>)}</ul>}
      </Loaded>
    </div>
  );
}

export function ScenarioForm({ type, only, preset, name, columns }) {
  const query = useGet('/simulations/types', null, { staleTime: Infinity });
  const allowed = useCan('simulations:run');
  if (!allowed) return <RecentRuns type={type} />;
  return <Loaded query={query} skeleton={<SkeletonRows rows={4} />}>{(types) => <Form key={`${type}${name}`} type={types.find((t) => t.type === type)} only={only} preset={preset} name={name} columns={columns} />}</Loaded>;
}
