import { Check, LogOut, Plus, UserCheck, UserX } from 'lucide-react';
import { useState } from 'react';
import { PageHeader, Panel } from '@/components/panel.jsx';
import { Badge, StatusBadge } from '@/components/ui/badge.jsx';
import { Button, IconButton } from '@/components/ui/button.jsx';
import { Slider, Switch, Tabs } from '@/components/ui/controls.jsx';
import { Field, Input, SearchInput, Select } from '@/components/ui/field.jsx';
import { Confirm, Dialog } from '@/components/ui/overlay.jsx';
import { Empty, Loaded } from '@/components/ui/states.jsx';
import { DataTable, Pager } from '@/components/ui/table.jsx';
import { api } from '@/lib/api.js';
import { ago, dateTime, label, num, roleName } from '@/lib/format.js';
import { useGet, useSend } from '@/lib/query.js';
import { useAuth, useCan } from '@/stores/auth.js';

const ROLES = ['SUPER_ADMIN', 'CITY_ADMIN', 'URBAN_ANALYST', 'OPERATOR', 'VIEWER'].map((value) => ({ value, label: roleName(value) }));
const isAdmin = (role) => ['SUPER_ADMIN', 'CITY_ADMIN'].includes(role);

export default function Admin() {
  const [tab, setTab] = useState('users');
  const system = useCan('admin:system');
  const tabs = [{ value: 'users', label: 'Users' }, { value: 'roles', label: 'Roles and permissions' }, { value: 'audit', label: 'Audit log' }, { value: 'system', label: 'System' }];
  return (
    <>
      <PageHeader title="Administration" description="Who can use NEO CITY, what they did, and whether the platform is healthy." />
      <Tabs label="Section" value={tab} onChange={setTab} tabs={tabs}>{{ users: <Users />, roles: <Roles />, audit: <Audit />, system: <System configure={system} /> }[tab]}</Tabs>
    </>
  );
}

function Users() {
  const me = useAuth((s) => s.user);
  const [filters, setFilters] = useState({ q: '', role: '', status: '' });
  const [page, setPage] = useState(1);
  const [creating, setCreating] = useState(false);
  const set = (key) => (v) => { setFilters((f) => ({ ...f, [key]: v })); setPage(1); };
  const query = useGet('/admin/users', { ...filters, page, limit: 15 }, { withMeta: true });
  const update = useSend(({ id, ...body }) => api.patch(`/admin/users/${id}`, body), { refresh: ['/admin'], success: (u) => `${u.name} is updated` });
  const revoke = useSend((u) => api.post(`/admin/users/${u.id}/revoke-sessions`), { refresh: ['/admin'], success: (_, u) => `${u.name} is signed out everywhere` });
  // The server applies the same rule; this only avoids offering what it would refuse.
  const editable = (u) => u.id !== me.id && (me.role === 'SUPER_ADMIN' || !isAdmin(u.role));
  const roles = ROLES.filter((r) => me.role === 'SUPER_ADMIN' || !isAdmin(r.value));
  return (
    <Panel title="Users" actions={<Button size="sm" variant="primary" onClick={() => setCreating(true)}><Plus aria-hidden />Add a user</Button>}>
      <div className="grid gap-2 border-b p-3 sm:grid-cols-3"><SearchInput label="Search users" value={filters.q} onChange={(e) => set('q')(e.target.value)} /><Select aria-label="Role" placeholder="All roles" options={ROLES} value={filters.role} onChange={set('role')} /><Select aria-label="Status" placeholder="Any status" options={['active', 'suspended'].map((v) => ({ value: v, label: label(v) }))} value={filters.status} onChange={set('status')} /></div>
      <Loaded query={query} isEmpty={(d) => !d.data.length} empty={<Empty title="No users match these filters" />}>
        {({ data, meta }) => (
          <><DataTable caption="Users" rows={data} columns={[
            { key: 'name', label: 'Name', render: (u) => <span className="block py-1.5"><span className="block font-medium">{u.name}{u.id === me.id && <span className="font-normal text-muted"> (you)</span>}</span><span className="text-sm text-muted">{u.email}</span></span> },
            { key: 'role', label: 'Role', render: (u) => (editable(u) && !u.isDemo ? <Select aria-label={`Role of ${u.name}`} className="w-40" options={roles} value={u.role} disabled={update.isPending} onChange={(role) => update.mutate({ id: u.id, role })} /> : roleName(u.role)) },
            { key: 'status', label: 'Status', render: (u) => <StatusBadge status={u.status} /> },
            { key: 'mfa', label: 'Two-step sign-in', render: (u) => (u.mfaEnabled ? <Badge tone="success">On</Badge> : <span className="text-muted">Off</span>) },
            { key: 'seen', label: 'Last sign-in', render: (u) => <span className="whitespace-nowrap text-muted">{ago(u.lastLoginAt)}</span> },
            { key: 'actions', label: 'Actions', align: 'right', render: (u) => editable(u) && (
              <span className="inline-flex gap-1">
                <Confirm title={`Sign ${u.name} out everywhere?`} body="Every session of this account ends now." action="Sign out" onConfirm={() => revoke.mutateAsync(u)} trigger={(open) => <IconButton label="End all sessions" icon={LogOut} size="icon-sm" onClick={open} />} />
                {u.status === 'active' ? <Confirm title={`Suspend ${u.name}?`} body="They are signed out now and cannot sign in until the account is active again." action="Suspend" onConfirm={() => update.mutateAsync({ id: u.id, status: 'suspended' })} trigger={(open) => <IconButton label="Suspend" icon={UserX} size="icon-sm" onClick={open} />} /> : <IconButton label="Activate" icon={UserCheck} size="icon-sm" onClick={() => update.mutate({ id: u.id, status: 'active' })} />}
              </span>
            ) },
          ]} /><Pager meta={meta} onPage={setPage} /></>
        )}
      </Loaded>
      {creating && <CreateUser roles={roles} onClose={() => setCreating(false)} />}
    </Panel>
  );
}

function CreateUser({ roles, onClose }) {
  const [form, setForm] = useState({ name: '', email: '', password: '', role: 'VIEWER' });
  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });
  const create = useSend(() => api.post('/admin/users', form), { refresh: ['/admin'], success: (u) => `${u.name} can sign in now`, onSuccess: onClose, onError: () => {} });
  const errors = create.error?.fields ?? {};
  return (
    <Dialog open onOpenChange={onClose} title="Add a user" actions={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button type="submit" form="add-user" variant="primary" busy={create.isPending}>Add user</Button></>}>
      <form id="add-user" className="grid gap-4" noValidate onSubmit={(e) => { e.preventDefault(); create.mutate(); }}>
        <Field label="Name" error={errors.name}>{(p) => <Input {...p} autoComplete="off" value={form.name} onChange={set('name')} />}</Field>
        <Field label="Email" error={errors.email}>{(p) => <Input {...p} type="email" autoComplete="off" value={form.email} onChange={set('email')} />}</Field>
        <Field label="Initial password" hint="At least 12 characters. Ask them to change it in Settings." error={errors.password}>{(p) => <Input {...p} type="password" autoComplete="new-password" value={form.password} onChange={set('password')} />}</Field>
        <Field label="Role">{(p) => <Select {...p} options={roles} value={form.role} onChange={(role) => setForm({ ...form, role })} />}</Field>
        {create.isError && !Object.keys(errors).length && <p role="alert" className="text-sm text-[#ff8a99]">{create.error.message}</p>}
      </form>
    </Dialog>
  );
}

function Roles() {
  const query = useGet('/admin/roles');
  return (
    <Panel title="Roles and permissions" note="Defined in the server code, so a permission cannot be changed by mistake or by a compromised account.">
      <Loaded query={query}>
        {({ permissions, roles }) => <DataTable caption="Permissions of each role" rowKey={(r) => r.key} rows={Object.entries(permissions).map(([key, text]) => ({ key, text }))} columns={[{ key: 'text', label: 'Permission' }, ...roles.map((r) => ({ key: r.role, align: 'right', label: <span className="grid"><span className="text-text">{roleName(r.role)}</span><span className="font-normal">{num(r.users)} {r.users === 1 ? 'user' : 'users'}</span></span>, render: (p) => (r.permissions.includes(p.key) ? <><Check className="ml-auto size-4 text-success" aria-hidden /><span className="sr-only">Allowed</span></> : <span className="text-muted" aria-label="Not allowed">–</span>) }))]} />}
      </Loaded>
    </Panel>
  );
}

const GROUPS = ['auth', 'user', 'building', 'road', 'intersection', 'sensor', 'asset', 'simulation', 'alert', 'report', 'system'].map((value) => ({ value: `${value}.`, label: label(value) }));
function Audit() {
  const [q, setQ] = useState('');
  const [action, setAction] = useState('');
  const [page, setPage] = useState(1);
  const query = useGet('/admin/audit-logs', { q, action, page, limit: 20 }, { withMeta: true });
  return (
    <Panel title="Audit log" note="Security events and every change, newest first" actions={<><SearchInput label="Search person, action or target" className="w-72" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} /><Select aria-label="Kind" className="w-40" placeholder="All events" options={GROUPS} value={action} onChange={(v) => { setAction(v); setPage(1); }} /></>}>
      <Loaded query={query} isEmpty={(d) => !d.data.length} empty={<Empty title="No events match" />}>
        {({ data, meta }) => <><DataTable dense caption="Audit log" rows={data} columns={[{ key: 'at', label: 'Time', render: (e) => <span className="whitespace-nowrap">{dateTime(e.at)}</span> }, { key: 'actorEmail', label: 'Person', render: (e) => e.actorEmail ?? <span className="text-muted">Not signed in</span> }, { key: 'action', label: 'Action', render: (e) => label(e.action.replaceAll('.', ' ')) }, { key: 'target', label: 'Target' }, { key: 'ip', label: 'Address', className: 'text-muted' }, { key: 'requestId', label: 'Request', className: 'text-muted', render: (e) => e.requestId?.slice(0, 8) }]} /><Pager meta={meta} onPage={setPage} /></>}
      </Loaded>
    </Panel>
  );
}

function System({ configure }) {
  const health = useGet('/admin/health', null, { refetchInterval: 15e3 });
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Panel title="Health">
        <Loaded query={health}>
          {(h) => (
            <dl className="divide-y">
              {[
                ['API', h.api.status, `Node ${h.api.node}, ${num(h.api.memoryMb)} MB, up ${num(h.api.uptimeSeconds / 3600, 1)} h`], ['Database', h.database.status], ['Redis', h.redis.status, h.redis.status === 'not configured' ? 'Rate limits are kept in memory. Fine for one API instance.' : undefined],
                ['Simulation service', h.simulation.status, h.simulation.version && `Version ${h.simulation.version}, ${num(h.simulation.activeRuns)} active`], ['NEO AI', h.ai.available ? 'up' : 'not configured', h.ai.label ?? h.ai.reason], ['Email', h.mail.status, h.mail.status === 'up' ? undefined : 'Messages are written to backend/.outbox instead of being sent.'],
              ].map(([name, status, note]) => <div key={name} className="flex items-start justify-between gap-4 px-4 py-2.5"><div><dt className="font-medium">{name}</dt>{note && <dd className="text-sm text-muted">{note}</dd>}</div><dd><StatusBadge status={status} /></dd></div>)}
              <div className="flex justify-between px-4 py-2.5"><dt className="font-medium">Active sessions</dt><dd className="num">{num(h.activeSessions)}</dd></div>
            </dl>
          )}
        </Loaded>
      </Panel>
      {configure ? <Configuration /> : <Panel title="Configuration"><Empty title="Only a super admin can change the configuration" /></Panel>}
    </div>
  );
}

function Configuration() {
  const query = useGet('/admin/settings');
  return <Panel title="Configuration" note="Takes effect at once, without a restart"><Loaded query={query}>{(d) => <ConfigurationForm key={JSON.stringify(d.settings)} {...d} />}</Loaded></Panel>;
}
function ConfigurationForm({ settings, environment }) {
  const [form, setForm] = useState(settings);
  const save = useSend(() => api.patch('/admin/settings', form), { refresh: ['/admin'], success: 'Configuration saved' });
  const seconds = (key, text, min, max, step, hint) => <div className="grid gap-1"><div className="flex justify-between gap-3"><span className="font-medium">{text}</span><output className="num">{form[key]} s</output></div><Slider label={text} min={min} max={max} step={step} value={form[key]} onChange={(v) => setForm({ ...form, [key]: v })} format={(v) => `${v} seconds`} /><p className="text-sm text-muted">{hint}</p></div>;
  const yes = (v) => (v ? 'On' : 'Off');
  return (
    <div className="grid gap-5 p-4">
      {seconds('broadcastSeconds', 'Live update interval', 2, 60, 1, 'How often browsers receive new traffic and energy values.')}
      {seconds('readingSeconds', 'Sensor storage interval', 30, 900, 30, 'How often sensor values are written to the database.')}
      <div className="flex items-center justify-between gap-4"><div><p className="font-medium">Automatic alerts</p><p className="text-sm text-muted">Raise and close alerts from the city model.</p></div><Switch label="Automatic alerts" checked={form.alertsEnabled} onChange={(v) => setForm({ ...form, alertsEnabled: v })} /></div>
      <Button variant="primary" className="justify-self-start" busy={save.isPending} disabled={JSON.stringify(form) === JSON.stringify(settings)} onClick={() => save.mutate()}>Save configuration</Button>
      <div className="border-t pt-4"><h3 className="mb-2 font-medium">Set on the server</h3><dl className="grid grid-cols-2 gap-x-6 gap-y-1.5">{[['Mode', label(environment.mode)], ['Registration', yes(environment.registration)], ['Demo account', yes(environment.demo)], ['Secure cookies', yes(environment.secureCookies)], ['Email', label(environment.mail)]].map(([k, v]) => <div key={k} className="col-span-2 grid grid-cols-subgrid"><dt className="text-muted">{k}</dt><dd className="text-right">{v}</dd></div>)}</dl></div>
    </div>
  );
}
