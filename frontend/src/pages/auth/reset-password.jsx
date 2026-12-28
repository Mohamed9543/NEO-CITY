import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button.jsx';
import { Field, Input } from '@/components/ui/field.jsx';
import { api } from '@/lib/api.js';
import { useSend } from '@/lib/query.js';
import { AuthLayout } from './layout.jsx';
import { useLinkToken } from './link-token.js';

export default function ResetPassword() {
  const token = useLinkToken();
  const [password, setPassword] = useState('');
  const reset = useSend(() => api.post('/auth/reset-password', { token, password }), { onError: () => {} });
  if (!token) return <AuthLayout title="This link is incomplete" description="Open the link from your email again, or request a new one." footer={<Link to="/forgot-password">Request a new link</Link>} />;
  if (reset.isSuccess) return <AuthLayout title="Your password is changed" description="You were signed out on every device."><Button asChild variant="primary" size="lg"><Link to="/login">Sign in</Link></Button></AuthLayout>;
  return (
    <AuthLayout title="Choose a new password" footer={<Link to="/forgot-password">Request a new link</Link>}>
      <form className="grid gap-4" noValidate onSubmit={(e) => { e.preventDefault(); reset.mutate(); }}>
        <Field label="New password" hint="At least 12 characters. A few unrelated words work well." error={reset.error?.fields.password ?? reset.error?.message}>{(p) => <Input {...p} type="password" autoComplete="new-password" autoFocus value={password} onChange={(e) => setPassword(e.target.value)} />}</Field>
        <Button type="submit" variant="primary" size="lg" busy={reset.isPending}>Save password</Button>
      </form>
    </AuthLayout>
  );
}
