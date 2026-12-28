import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button.jsx';
import { Field, Input } from '@/components/ui/field.jsx';
import { api } from '@/lib/api.js';
import { useSend } from '@/lib/query.js';
import { AuthLayout } from './layout.jsx';

export default function ForgotPassword() {
  const [email, setEmail] = useState('');
  const request = useSend(() => api.post('/auth/forgot-password', { email }), { onError: () => {} });
  const footer = <Link to="/login">Back to sign in</Link>;
  if (request.isSuccess) return <AuthLayout title="Check your inbox" description={`If ${email} has an account, a reset link is on its way. It works for one hour.`} footer={footer} />;
  return (
    <AuthLayout title="Reset your password" description="Enter your email and we will send you a link." footer={footer}>
      <form className="grid gap-4" noValidate onSubmit={(e) => { e.preventDefault(); request.mutate(); }}>
        <Field label="Email" error={request.error?.fields.email ?? request.error?.message}>{(p) => <Input {...p} type="email" autoComplete="username" autoFocus value={email} onChange={(e) => setEmail(e.target.value)} />}</Field>
        <Button type="submit" variant="primary" size="lg" busy={request.isPending}>Send reset link</Button>
      </form>
    </AuthLayout>
  );
}
