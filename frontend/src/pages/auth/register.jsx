import { MailCheck } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button.jsx';
import { Field, Input } from '@/components/ui/field.jsx';
import { api } from '@/lib/api.js';
import { useGet, useSend } from '@/lib/query.js';
import { AuthLayout } from './layout.jsx';

export default function Register() {
  const { data: options } = useGet('/auth/options', null, { staleTime: Infinity });
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });
  const register = useSend(() => api.post('/auth/register', form), { onError: () => {} });
  const { error } = register;
  const footer = <>Already have an account? <Link to="/login">Sign in</Link></>;
  if (options && !options.registration) return <AuthLayout title="Registration is closed" description="Ask an administrator to create an account for you." footer={footer} />;
  if (register.isSuccess) return <AuthLayout title="Check your inbox" description={`We sent a link to ${form.email}. Open it within 24 hours to activate your account.`} footer={footer}><MailCheck className="size-8 text-success" aria-hidden /></AuthLayout>;
  return (
    <AuthLayout title="Create an account" description="New accounts can view the city. An administrator can give you more access." footer={footer}>
      <form className="grid gap-4" noValidate onSubmit={(e) => { e.preventDefault(); register.mutate(); }}>
        <Field label="Name" error={error?.fields.name}>{(p) => <Input {...p} autoComplete="name" autoFocus value={form.name} onChange={set('name')} />}</Field>
        <Field label="Email" error={error?.fields.email}>{(p) => <Input {...p} type="email" autoComplete="email" value={form.email} onChange={set('email')} />}</Field>
        <Field label="Password" hint="At least 12 characters. A few unrelated words work well." error={error?.fields.password}>{(p) => <Input {...p} type="password" autoComplete="new-password" value={form.password} onChange={set('password')} />}</Field>
        {error && !error.details && <p role="alert" className="text-sm text-[#ff8a99]">{error.message}</p>}
        <Button type="submit" variant="primary" size="lg" busy={register.isPending}>Create account</Button>
      </form>
    </AuthLayout>
  );
}
