import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button.jsx';
import { Field, Input } from '@/components/ui/field.jsx';
import { api } from '@/lib/api.js';
import { useGet, useSend } from '@/lib/query.js';
import { setUser, useAuth } from '@/stores/auth.js';
import { AuthLayout } from './layout.jsx';

// Only paths inside the app are followed after signing in.
const destination = (state) => (typeof state?.from === 'string' && /^\/app(\/|\?|$)/.test(state.from) ? state.from : '/app');

export function useDemo() {
  const navigate = useNavigate();
  return useSend(() => api.post('/auth/demo'), { onSuccess: ({ user }) => { setUser(user); navigate('/app/city'); } });
}

export default function Login() {
  const { state } = useLocation();
  const navigate = useNavigate();
  const status = useAuth((s) => s.status);
  const { data: options } = useGet('/auth/options', null, { staleTime: Infinity });
  const [form, setForm] = useState({ email: '', password: '', code: '' });
  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });
  const codeInput = useRef(null);
  const login = useSend(() => api.post('/auth/login', { email: form.email, password: form.password, ...(form.code && { code: form.code }) }), {
    onSuccess: ({ user }) => { setUser(user); navigate(destination(state), { replace: true }); }, onError: () => {},
  });
  const demo = useDemo();
  const { error } = login;
  const [mfa, setMfa] = useState(false);
  useEffect(() => { if (error?.code === 'MFA_REQUIRED') setMfa(true); }, [error]);
  useEffect(() => { if (mfa) codeInput.current?.focus(); }, [mfa]);
  if (status === 'in' && !login.isPending && !demo.isPending) return <Navigate to={destination(state)} replace />;

  return (
    <AuthLayout title={mfa ? 'Enter your code' : 'Sign in to NEO CITY'} description={mfa ? 'Use the 6-digit code from your authenticator app, or a recovery code.' : undefined} footer={options?.registration && !mfa && <>New here? <Link to="/register">Create an account</Link></>}>
      <form className="grid gap-4" noValidate onSubmit={(e) => { e.preventDefault(); login.mutate(); }}>
        {mfa ? (
          <Field label="Verification code" error={error?.code === 'MFA_INVALID' ? error.message : undefined}>{(p) => <Input {...p} ref={codeInput} autoComplete="one-time-code" value={form.code} onChange={set('code')} className="num tracking-widest" />}</Field>
        ) : (
          <>
            <Field label="Email" error={error?.fields.email}>{(p) => <Input {...p} type="email" autoComplete="username" autoFocus value={form.email} onChange={set('email')} />}</Field>
            <Field label="Password" error={error?.fields.password}>{(p) => <Input {...p} type="password" autoComplete="current-password" value={form.password} onChange={set('password')} />}</Field>
          </>
        )}
        {error && !['MFA_REQUIRED', 'MFA_INVALID'].includes(error.code) && !error.details && <p role="alert" className="text-sm text-[#ff8a99]">{error.message}</p>}
        <Button type="submit" variant="primary" size="lg" busy={login.isPending}>{mfa ? 'Verify' : 'Sign in'}</Button>
        {mfa ? <Button variant="ghost" onClick={() => { setMfa(false); setForm({ ...form, code: '' }); login.reset(); }}>Use a different account</Button> : <Link to="/forgot-password" className="justify-self-start text-sm font-medium text-muted hover:text-text hover:underline">Forgot your password?</Link>}
      </form>
      {options?.demo && !mfa && (
        <div className="mt-6 border-t pt-6">
          <p className="text-muted">Just looking around? The demo account can explore everything but change nothing.</p>
          <Button className="mt-3 w-full" size="lg" busy={demo.isPending} onClick={() => demo.mutate()}>Explore the demo</Button>
        </div>
      )}
    </AuthLayout>
  );
}
