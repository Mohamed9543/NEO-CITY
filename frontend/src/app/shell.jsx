import { Activity, Bell, Bot, Building2, CarFront, ChartNoAxesCombined, FlaskConical, Info, LayoutDashboard, Leaf, LogOut, Menu as MenuIcon, Orbit, Settings, ShieldCheck, Siren, Wifi, WifiOff, Zap } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, Navigate, NavLink, Outlet, useLocation, useMatches, useNavigate } from 'react-router-dom';
import { Brand, Mark } from '@/components/brand.jsx';
import { Badge } from '@/components/ui/badge.jsx';
import { Button, IconButton } from '@/components/ui/button.jsx';
import { Menu, Popover } from '@/components/ui/menu.jsx';
import { Overlay } from '@/components/ui/overlay.jsx';
import { Empty, ErrorState, Loaded } from '@/components/ui/states.jsx';
import { Tooltip } from '@/components/ui/tooltip.jsx';
import { api } from '@/lib/api.js';
import { cn } from '@/lib/cn.js';
import { SEVERITY_TONE } from '@/lib/domain.js';
import { ago, clockSeconds, day, inUnits, num, roleName, setCityOffset } from '@/lib/format.js';
import { useGet, useSend } from '@/lib/query.js';
import { loadUser, signOut, useAuth, useCan, useCitySlug } from '@/stores/auth.js';
import { connectLive, disconnectLive, useChannel, useLive } from '@/stores/live.js';

const NAV = [
  [
    { to: '/app', label: 'Overview', icon: LayoutDashboard, end: true },
    { to: '/app/city', label: '3D city', icon: Orbit },
    { to: '/app/monitoring', label: 'Monitoring', icon: Activity },
  ],
  [
    { to: '/app/traffic', label: 'Traffic', icon: CarFront },
    { to: '/app/energy', label: 'Energy', icon: Zap },
    { to: '/app/environment', label: 'Environment', icon: Leaf },
  ],
  [
    { to: '/app/simulations', label: 'Simulations', icon: FlaskConical },
    { to: '/app/ai', label: 'NEO AI', icon: Bot },
    { to: '/app/reports', label: 'Reports', icon: ChartNoAxesCombined },
  ],
  [
    { to: '/app/infrastructure', label: 'Infrastructure', icon: Building2 },
    { to: '/app/alerts', label: 'Alerts', icon: Siren },
    { to: '/app/admin', label: 'Administration', icon: ShieldCheck, permission: 'admin:users' },
  ],
];

function Nav({ compact, onNavigate }) {
  const permissions = useAuth((s) => s.user.permissions);
  return (
    <nav aria-label="Main" className="flex-1 overflow-y-auto px-2 py-2">
      {NAV.map((group, i) => (
        <ul key={group[0].to} className={cn('grid gap-0.5 py-2', i > 0 && 'border-t')}>
          {group.filter((n) => !n.permission || permissions.includes(n.permission)).map(({ to, label, icon: Icon, end }) => {
            // A plain string: the tooltip's trigger cannot merge NavLink's className function.
            const link = (
              <NavLink to={to} end={end} onClick={onNavigate} aria-label={compact ? label : undefined} className={cn('flex h-9 items-center gap-3 rounded-md px-2.5 font-medium text-muted transition-colors hover:bg-surface hover:text-text pointer-coarse:h-11 aria-[current=page]:bg-raised aria-[current=page]:text-text [&_svg]:size-4.5 [&_svg]:shrink-0 aria-[current=page]:[&_svg]:text-primary', compact && 'justify-center px-0')}>
                <Icon aria-hidden />{!compact && label}
              </NavLink>
            );
            return <li key={to}>{compact ? <Tooltip content={label} side="right">{link}</Tooltip> : link}</li>;
          })}
        </ul>
      ))}
    </nav>
  );
}

function CityClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 1000); return () => clearInterval(t); }, []);
  return <time className="num flex items-baseline gap-2 whitespace-nowrap" dateTime={now.toISOString()} title="Neo City local time"><span className="text-lg font-semibold">{clockSeconds(now)}</span><span className="text-sm text-muted max-sm:hidden">{day(now)}</span></time>;
}

function Conditions({ slug }) {
  const units = useAuth((s) => s.user.preferences.units);
  const { data } = useGet(`/cities/${slug}/overview`);
  if (!data) return null;
  const [temperature, degrees] = inUnits(data.weather.temperature, '°C', units);
  const [wind, speed] = inUnits(data.weather.windSpeed, 'm/s', units);
  return <p className="num text-sm whitespace-nowrap text-muted max-lg:hidden">{num(temperature)} {degrees}, wind {num(wind)} {speed}, AQI {data.air.aqi}</p>;
}

function Connection() {
  const status = useLive((s) => s.status);
  if (status === 'live') return <Badge tone="success" icon={Wifi} className="max-md:hidden">Live</Badge>;
  return <Badge tone={status === 'offline' ? 'warning' : 'neutral'} icon={WifiOff}><span role="status">{status === 'offline' ? 'Reconnecting' : 'Connecting'}</span></Badge>;
}

function Notifications() {
  const [open, setOpen] = useState(false);
  const query = useGet('/notifications', { limit: 8 }, { withMeta: true });
  const unread = query.data?.meta.unread ?? 0;
  const read = useSend(() => api.post('/notifications/read'), { refresh: ['/notifications'] });
  return (
    <Popover open={open} onOpenChange={setOpen} className="w-88" trigger={(
      <Button variant="ghost" size="icon" aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'}><Bell aria-hidden />{unread > 0 && <span className="num absolute top-0.5 right-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-danger px-1 text-[0.6875rem] leading-none font-semibold text-bg">{unread > 99 ? '99+' : unread}</span>}</Button>
    )}>
      <div className="flex items-center justify-between border-b py-2 pr-2 pl-4"><p className="font-semibold">Notifications</p><Button size="sm" variant="ghost" disabled={!unread} busy={read.isPending} onClick={() => read.mutate()}>Mark all as read</Button></div>
      <Loaded query={query} isEmpty={(d) => !d.data.length} empty={<Empty icon={Bell} title="Nothing new">Alerts that match your notification settings appear here.</Empty>}>
        {({ data }) => (
          <ul>
            {data.map((n) => (
              <li key={n.id} className="border-b last:border-0"><Link to={n.link} onClick={() => setOpen(false)} className="block px-4 py-2.5 hover:bg-raised"><span className="flex items-start justify-between gap-3"><Badge tone={SEVERITY_TONE[n.severity]} className="items-start whitespace-normal [&_svg]:mt-0.5"><span className={cn(!n.readAt ? 'text-text' : 'text-muted')}>{n.title}</span></Badge><span className="shrink-0 text-xs text-muted">{ago(n.createdAt)}</span></span></Link></li>
            ))}
          </ul>
        )}
      </Loaded>
      <Link to="/app/alerts" onClick={() => setOpen(false)} className="block border-t px-4 py-2.5 text-sm font-medium text-primary hover:underline">Open the alerts center</Link>
    </Popover>
  );
}

const SyntheticNotice = () => (
  <Popover className="w-76 p-4" trigger={<Button variant="ghost" size="sm" className="text-warning hover:text-warning"><Info aria-hidden /><span className="max-sm:sr-only">Synthetic data</span></Button>}>
    <p className="font-semibold">Neo City is not a real place</p>
    <p className="mt-1 text-sm text-muted">Every reading, alert and trend is calculated by a deterministic city model. Nothing here is a measurement of a real city, and it must not be used for real decisions.</p>
  </Popover>
);

export function AppShell() {
  const { status, user } = useAuth();
  const location = useLocation();
  if (status === 'loading') return <div className="grid h-dvh place-items-center" role="status" aria-label="Loading NEO CITY"><Mark className="size-12 animate-skeleton" /></div>;
  if (status === 'error') return <main className="grid h-dvh place-items-center"><ErrorState error={{ message: 'The NEO CITY server cannot be reached.' }} onRetry={loadUser} /></main>;
  if (status === 'out') return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  return <Shell user={user} />;
}

function Shell({ user }) {
  const navigate = useNavigate();
  const slug = useCitySlug();
  const match = useMatches().at(-1);
  const { immersive, permission } = match?.handle ?? {};
  const allowed = useCan(permission ?? 'city:read');
  const [menu, setMenu] = useState(false);
  const { data: city } = useGet(`/cities/${slug}`, null, { staleTime: 5 * 60e3 });
  if (city) setCityOffset(city.utcOffsetMinutes);
  useEffect(() => { connectLive(); return disconnectLive; }, []);
  useChannel('telemetry');
  useChannel('alerts');

  return (
    <div className="flex h-dvh overflow-hidden">
      <a href="#main" className="absolute top-2 left-2 z-70 -translate-y-20 rounded-md bg-primary px-4 py-2 font-medium text-bg focus:translate-y-0">Skip to content</a>
      <aside className={cn('hidden shrink-0 flex-col border-r bg-panel md:flex', immersive ? 'w-14' : 'w-14 xl:w-52')}>
        <Link to="/app" aria-label="NEO CITY overview" className="flex h-14 items-center border-b px-3.5">{immersive ? <Mark /> : <><Mark className="xl:hidden" /><Brand className="hidden xl:flex" /></>}</Link>
        {immersive ? <Nav compact /> : <><div className="flex min-h-0 flex-1 xl:hidden"><Nav compact /></div><div className="hidden min-h-0 flex-1 xl:flex"><Nav /></div></>}
      </aside>
      <Overlay kind="nav" open={menu} onOpenChange={setMenu} title="NEO CITY" className="[&>div]:p-0"><Nav onNavigate={() => setMenu(false)} /></Overlay>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 shrink-0 items-center gap-3 border-b bg-panel px-3 sm:gap-5 sm:px-5">
          <IconButton label="Open menu" icon={MenuIcon} className="md:hidden" onClick={() => setMenu(true)} />
          <CityClock />
          <Conditions slug={slug} />
          <div className="ml-auto flex items-center gap-1 sm:gap-3">
            <Connection /><SyntheticNotice /><Notifications />
            <Menu
              trigger={<Button variant="ghost" className="px-1.5"><span className="grid size-7 place-items-center rounded-full bg-raised text-xs font-semibold text-text">{user.name.split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase()}</span><span className="sr-only">, account of {user.name}</span></Button>}
              header={<><p className="font-medium">{user.name}</p><p className="text-sm text-muted">{user.isDemo ? 'Demo account, read only' : roleName(user.role)}</p></>}
              items={[{ label: 'Settings', icon: Settings, onSelect: () => navigate('/app/settings') }, { label: 'Sign out', icon: LogOut, onSelect: async () => { await signOut(); navigate('/'); } }]}
            />
          </div>
        </header>
        <main id="main" tabIndex={-1} className={cn('min-h-0 flex-1 focus:outline-none', immersive ? 'overflow-hidden' : 'overflow-y-auto')}>
          {allowed ? (immersive ? <Outlet /> : <div className="mx-auto max-w-[110rem] p-4 sm:p-5">{<Outlet />}</div>) : <Empty icon={ShieldCheck} title="You do not have access to this page" className="pt-24">Ask an administrator if you need it for your work.</Empty>}
        </main>
      </div>
    </div>
  );
}
