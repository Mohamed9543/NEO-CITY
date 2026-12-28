import { Field, Input, Select } from '@/components/ui/field.jsx';

export function FormField({ field, value, onChange, error }) {
  const { key, label, hint, options, number, nullable, ...limits } = field;
  return (
    <Field label={label} hint={hint} error={error} className={key === 'name' ? 'col-span-2' : undefined}>
      {(p) => (options ? <Select {...p} options={options} placeholder={nullable ? 'None' : undefined} value={value ?? ''} onChange={onChange} /> : <Input {...p} type={number ? 'number' : 'text'} inputMode={number ? 'decimal' : undefined} min={limits.min} max={limits.max} step={limits.step} maxLength={number ? undefined : 80} required value={value ?? ''} onChange={(e) => onChange(e.target.value)} />)}
    </Field>
  );
}
