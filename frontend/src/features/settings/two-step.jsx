import { useState } from 'react';
import { Panel } from '@/components/panel.jsx';
import { Badge } from '@/components/ui/badge.jsx';
import { Button } from '@/components/ui/button.jsx';
import { Field, Input } from '@/components/ui/field.jsx';
import { api } from '@/lib/api.js';
import { useSend } from '@/lib/query.js';
import { setUser, useAuth } from '@/stores/auth.js';
import { toast } from '@/stores/toasts.js';

const mark = (mfaEnabled) => setUser({ ...useAuth.getState().user, mfaEnabled });
const quiet = { onError: () => {} };
const copy = (codes) => navigator.clipboard.writeText(codes.join('\n'))
  .then(() => toast({ tone: 'success', title: 'Recovery codes copied' }), () => toast({ tone: 'danger', title: 'The codes were not copied', body: 'Select them and copy them by hand.' }));

export function TwoStep({ user }) {
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [open, setOpen] = useState(false);
  const [recovery, setRecovery] = useState(null);
  const setup = useSend(() => api.post('/auth/mfa/setup', { password }), { ...quiet, onSuccess: () => setPassword('') });
  const enable = useSend(() => api.post('/auth/mfa/enable', { code }), { ...quiet, onSuccess: ({ recoveryCodes }) => { setRecovery(recoveryCodes); setCode(''); mark(true); } });
  const disable = useSend(() => api.post('/auth/mfa/disable', { password }), { ...quiet, success: 'Two-step sign-in is off', onSuccess: () => { setPassword(''); setOpen(false); mark(false); } });
  const confirm = user.mfaEnabled ? disable : setup;

  let body;
  if (recovery) {
    body = (
      <div className="grid gap-3">
        <p>Two-step sign-in is on. Save these recovery codes somewhere safe. Each works once if you lose your phone, and they are not shown again.</p>
        <ul className="num grid w-fit grid-cols-2 gap-x-8 gap-y-1 rounded-md border bg-bg px-4 py-3 font-medium tracking-wide">{recovery.map((c) => <li key={c}>{c}</li>)}</ul>
        <div className="flex gap-2"><Button onClick={() => copy(recovery)}>Copy codes</Button><Button variant="primary" onClick={() => { setRecovery(null); setOpen(false); setup.reset(); }}>I have saved them</Button></div>
      </div>
    );
  } else if (setup.data && !user.mfaEnabled) {
    body = (
      <form className="flex flex-wrap gap-6" onSubmit={(e) => { e.preventDefault(); enable.mutate(); }}>
        <img src={setup.data.qr} alt="QR code for your authenticator app" width="168" height="168" className="rounded-md bg-white p-2" />
        <div className="grid max-w-sm content-start gap-3">
          <p>Scan the code with an authenticator app, then enter the 6 digits it shows.</p>
          <p className="text-sm text-muted">Cannot scan? Enter this key: <span className="num break-all text-text">{setup.data.secret}</span></p>
          <Field label="Verification code" error={enable.error?.fields.code ?? enable.error?.message}>{(p) => <Input {...p} autoFocus inputMode="numeric" autoComplete="one-time-code" maxLength={6} className="num w-40 tracking-widest" value={code} onChange={(e) => setCode(e.target.value)} />}</Field>
          <Button type="submit" variant="primary" className="justify-self-start" disabled={code.length !== 6} busy={enable.isPending}>Turn on</Button>
        </div>
      </form>
    );
  } else if (open) {
    body = (
      <form className="grid gap-4 sm:max-w-md" onSubmit={(e) => { e.preventDefault(); confirm.mutate(); }}>
        <Field label="Confirm your password" error={confirm.error?.fields.password ?? confirm.error?.message}>{(p) => <Input {...p} type="password" autoFocus autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />}</Field>
        <div className="flex gap-2"><Button type="submit" variant={user.mfaEnabled ? 'danger' : 'primary'} disabled={!password} busy={confirm.isPending}>{user.mfaEnabled ? 'Turn off' : 'Continue'}</Button><Button variant="ghost" onClick={() => { setOpen(false); setPassword(''); confirm.reset(); }}>Cancel</Button></div>
      </form>
    );
  } else {
    body = <div className="flex flex-wrap items-center justify-between gap-4"><p className="max-w-md text-muted">{user.mfaEnabled ? 'You enter a code from your authenticator app each time you sign in.' : 'Ask for a code from your phone as well as your password when you sign in.'}</p><Button onClick={() => setOpen(true)}>{user.mfaEnabled ? 'Turn off' : 'Set up'}</Button></div>;
  }
  return <Panel title="Two-step sign-in" actions={<Badge tone={user.mfaEnabled ? 'success' : 'neutral'}>{user.mfaEnabled ? 'On' : 'Off'}</Badge>} bodyClassName="p-4">{body}</Panel>;
}
