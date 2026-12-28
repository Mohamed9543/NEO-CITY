import { Laptop, LogOut, Smartphone } from 'lucide-react';
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { PageHeader, Panel } from '@/components/panel.jsx';
import { Badge } from '@/components/ui/badge.jsx';
import { Button } from '@/components/ui/button.jsx';
import { Segmented, Switch, Tabs } from '@/components/ui/controls.jsx';
import { Field, Input, Select } from '@/components/ui/field.jsx';
import { Confirm } from '@/components/ui/overlay.jsx';
import { Loaded } from '@/components/ui/states.jsx';
import { TwoStep } from '@/features/settings/two-step.jsx';
import { api } from '@/lib/api.js';
import { ago, fullDate, label, roleName } from '@/lib/format.js';
import { invalidate, useGet, useSend } from '@/lib/query.js';
import { setUser, useAuth } from '@/stores/auth.js';

const TABS = [{ value: 'profile', label: 'Profile' }, { value: 'display', label: 'Display' }, { value: 'notifications', label: 'Notifications' }, { value: 'security', label: 'Security' }];

export default function Settings() {
  const user = useAuth((s) => s.user);
  const [params, setParams] = useSearchParams();
  const tab = TABS.some((t) => t.value === params.get('tab')) ? params.get('tab') : 'profile';
  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader title="Settings" description={user.isDemo ? 'The demo account is shared, so its settings cannot be changed.' : 'These apply to your account on every device.'} />
      <Tabs label="Section" value={tab} onChange={(t) => setParams({ tab: t }, { replace: true })} tabs={TABS}>{{ profile: <Profile user={user} />, display: <Display user={user} />, notifications: <Notifications user={user} />, security: <Security user={user} /> }[tab]}</Tabs>
    </div>
  );
}

const useSave = (options) => useSend((body) => api.patch('/users/me', body), { success: 'Saved', ...options, onSuccess: (saved) => { setUser({ ...useAuth.getState().user, ...saved }); invalidate('/cities'); } });
const Row = ({ title, note, children }) => <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-2 border-b px-4 py-3.5 last:border-0"><div className="max-w-md min-w-0"><p className="font-medium">{title}</p>{note && <p className="text-sm text-muted">{note}</p>}</div>{children}</div>;

function Profile({ user }) {
  const [name, setName] = useState(user.name);
  const save = useSave({ onError: () => {} });
  const cities = useGet('/cities');
  return (
    <Panel title="Profile">
      <form className="grid gap-4 border-b p-4 *:sm:max-w-md" onSubmit={(e) => { e.preventDefault(); save.mutate({ name }); }}>
        <Field label="Name" error={save.error?.fields.name ?? save.error?.message}>{(p) => <Input {...p} autoComplete="name" disabled={user.isDemo} value={name} onChange={(e) => setName(e.target.value)} />}</Field>
        <Button type="submit" variant="primary" className="justify-self-start" busy={save.isPending} disabled={user.isDemo || name.trim() === user.name}>Save name</Button>
      </form>
      <Row title="Email" note={user.emailVerified ? undefined : 'Open the link in the message we sent to confirm this address.'}><span className="flex items-center gap-3">{user.email}<Badge tone={user.emailVerified ? 'success' : 'warning'}>{user.emailVerified ? 'Verified' : 'Not verified'}</Badge></span></Row>
      <Row title="Role" note="Only an administrator can change it."><span>{roleName(user.role)}</span></Row>
      <Row title="Default city" note="Opened when you sign in."><Select aria-label="Default city" className="w-52" disabled={user.isDemo} options={(cities.data ?? []).map((c) => ({ value: c.slug, label: c.name }))} value={user.preferences.defaultCity} onChange={(defaultCity) => save.mutate({ preferences: { defaultCity } })} /></Row>
    </Panel>
  );
}

function Display({ user }) {
  const save = useSave();
  const p = user.preferences;
  const set = (preferences) => save.mutate({ preferences });
  return (
    <Panel title="Display">
      <Row title="3D graphics quality" note="Auto measures your device and adjusts while you use it."><Select aria-label="3D graphics quality" className="w-52" disabled={user.isDemo} options={['auto', 'low', 'medium', 'high', 'ultra'].map((value) => ({ value, label: label(value) }))} value={p.graphics} onChange={(graphics) => set({ graphics })} /></Row>
      <Row title="Units" note="Temperatures, speeds and lengths."><Segmented label="Units" value={p.units} onChange={(units) => !user.isDemo && set({ units })} options={[{ value: 'metric', label: 'Metric', disabled: user.isDemo }, { value: 'imperial', label: 'Imperial', disabled: user.isDemo }]} /></Row>
      <Row title="Reduce motion" note="Stops camera flights, moving vehicles and transitions. Your device setting is also respected."><Switch label="Reduce motion" disabled={user.isDemo} checked={p.reducedMotion} onChange={(reducedMotion) => set({ reducedMotion })} /></Row>
    </Panel>
  );
}

const CATEGORIES = { traffic: 'Traffic', energy: 'Energy', environment: 'Environment', sensor: 'Sensors', infrastructure: 'Infrastructure', security: 'Security' };
function Notifications({ user }) {
  const save = useSave();
  const n = user.preferences.notifications;
  const set = (notifications) => save.mutate({ preferences: { notifications } });
  const off = user.isDemo || !n.enabled;
  return (
    <Panel title="Notifications" note="Shown in the bell menu. The alerts center always lists everything.">
      <Row title="Notify me about alerts"><Switch label="Notify me about alerts" disabled={user.isDemo} checked={n.enabled} onChange={(enabled) => set({ enabled })} /></Row>
      <Row title="Lowest severity" note="Less severe alerts stay quiet."><Select aria-label="Lowest severity" className="w-52" disabled={off} options={['info', 'low', 'medium', 'high', 'critical'].map((value) => ({ value, label: label(value) }))} value={n.minSeverity} onChange={(minSeverity) => set({ minSeverity })} /></Row>
      {Object.entries(CATEGORIES).map(([key, name]) => <Row key={key} title={name}><Switch label={name} disabled={off} checked={n.categories.includes(key)} onChange={(on) => set({ categories: on ? [...n.categories, key] : n.categories.filter((c) => c !== key) })} /></Row>)}
    </Panel>
  );
}

function Security({ user }) {
  if (user.isDemo) return <Panel title="Security" bodyClassName="p-4"><p className="text-muted">The demo account has no password and no sessions you can manage.</p></Panel>;
  return <div className="grid gap-4"><Password /><TwoStep user={user} /><Sessions /></div>;
}

function Password() {
  const [form, setForm] = useState({ currentPassword: '', password: '' });
  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });
  const change = useSend(() => api.post('/auth/change-password', form), { refresh: ['/auth/sessions'], success: 'Password changed. Other devices are signed out.', onSuccess: () => setForm({ currentPassword: '', password: '' }), onError: () => {} });
  const errors = change.error?.fields ?? {};
  return (
    <Panel title="Password" bodyClassName="p-4">
      <form className="grid gap-4 sm:max-w-md" noValidate onSubmit={(e) => { e.preventDefault(); change.mutate(); }}>
        <Field label="Current password" error={errors.currentPassword ?? (change.isError && !errors.password ? change.error.message : undefined)}>{(p) => <Input {...p} type="password" autoComplete="current-password" value={form.currentPassword} onChange={set('currentPassword')} />}</Field>
        <Field label="New password" hint="At least 12 characters. A few unrelated words work well." error={errors.password}>{(p) => <Input {...p} type="password" autoComplete="new-password" value={form.password} onChange={set('password')} />}</Field>
        <Button type="submit" variant="primary" className="justify-self-start" disabled={!form.currentPassword || !form.password} busy={change.isPending}>Change password</Button>
      </form>
    </Panel>
  );
}

const device = (agent = '') => {
  const browser = agent.match(/(Edg|OPR|Firefox|Chrome|Safari)\//)?.[1];
  const system = agent.match(/(Windows|Android|iPhone|iPad|Mac OS X|Linux)/)?.[1];
  return [{ Edg: 'Edge', OPR: 'Opera' }[browser] ?? browser ?? 'Unknown browser', { 'Mac OS X': 'macOS' }[system] ?? system].filter(Boolean).join(' on ');
};
function Sessions() {
  const query = useGet('/auth/sessions');
  const end = useSend((id) => api.delete(`/auth/sessions/${id}`), { refresh: ['/auth/sessions'], success: 'That session has ended' });
  return (
    <Panel title="Active sessions" note="Devices that are signed in to your account">
      <Loaded query={query}>
        {(sessions) => (
          <ul>
            {sessions.map((s) => {
              const Icon = /Android|iPhone|Mobile/.test(s.userAgent) ? Smartphone : Laptop;
              return <li key={s.id} className="flex items-center gap-4 border-b px-4 py-3 last:border-0"><Icon className="size-5 shrink-0 text-muted" aria-hidden /><div className="min-w-0 flex-1"><p className="font-medium">{device(s.userAgent)}</p><p className="num text-sm text-muted">{s.ip?.replace('::ffff:', '')}, signed in {fullDate(s.createdAt)}, last used {ago(s.lastSeenAt)}</p></div>{s.current ? <Badge tone="success">This device</Badge> : <Confirm title="End this session?" body="That device has to sign in again." action="End session" onConfirm={() => end.mutateAsync(s.id)} trigger={(open) => <Button size="sm" onClick={open}><LogOut aria-hidden />End session</Button>} />}</li>;
            })}
          </ul>
        )}
      </Loaded>
    </Panel>
  );
}
