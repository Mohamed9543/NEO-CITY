import { useState } from 'react';
import { PATHS } from '@/components/city/object-details.jsx';
import { Button } from '@/components/ui/button.jsx';
import { api } from '@/lib/api.js';
import { useSend } from '@/lib/query.js';
import { EDIT_FIELDS, REFRESH, toBody } from './fields.js';
import { FormField } from './form-field.jsx';

export function EditForm({ kind, item }) {
  const fields = EDIT_FIELDS[kind].filter((f) => item.signalized !== false || !['cycleSeconds', 'greenShare'].includes(f.key));
  const [form, setForm] = useState(() => Object.fromEntries(fields.map((f) => [f.key, item[f.key] ?? ''])));
  const body = toBody(fields, form);
  const changes = Object.fromEntries(Object.entries(body).filter(([key, value]) => value !== (item[key] ?? null)));
  const save = useSend(() => api.patch(`${PATHS[kind]}/${item.code}`, changes), { refresh: REFRESH, success: `${item.name} is updated`, onError: () => {} });
  const fieldErrors = save.error?.fields ?? {};
  return (
    <form className="grid gap-4 border-t pt-4" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
      <h3 className="font-medium">Edit</h3>
      <div className="grid grid-cols-2 gap-3">{fields.map((f) => <FormField key={f.key} field={f} value={form[f.key]} error={fieldErrors[f.key]} onChange={(v) => setForm({ ...form, [f.key]: v })} />)}</div>
      {save.isError && !Object.keys(fieldErrors).length && <p role="alert" className="text-sm text-[#ff8a99]">{save.error.message}</p>}
      <Button type="submit" variant="primary" className="justify-self-start" disabled={!Object.keys(changes).length} busy={save.isPending}>Save changes</Button>
    </form>
  );
}
