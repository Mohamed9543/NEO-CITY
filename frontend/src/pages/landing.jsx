import { ArrowRight, Check } from 'lucide-react';
import { AnimatePresence, domAnimation, LazyMotion, m, useReducedMotion } from 'framer-motion';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Brand } from '@/components/brand.jsx';
import { useHeroCity } from '@/components/city/plan.jsx';
import { Button } from '@/components/ui/button.jsx';
import { webglAvailable } from '@/features/city3d/performance/quality.js';
import { CityView } from '@/features/city3d/index.jsx';
import { cn } from '@/lib/cn.js';
import { num } from '@/lib/format.js';
import { useGet } from '@/lib/query.js';
import { useAuth } from '@/stores/auth.js';
import { useDemo } from './auth/login.jsx';

const wrap = 'mx-auto w-full max-w-[82rem] px-5 sm:px-8';
const h2 = 'text-[clamp(1.75rem,3.4vw,2.75rem)] leading-[1.1] font-semibold tracking-[-0.025em]';
const lead = 'max-w-[62ch] text-pretty text-[1.0625rem] leading-relaxed text-muted';

export default function Landing() {
  const signedIn = useAuth((s) => s.status === 'in');
  const { data: options } = useGet('/auth/options', null, { staleTime: Infinity });
  const demo = useDemo();
  const access = { to: signedIn ? '/app' : '/login', label: signedIn ? 'Open the platform' : 'Access Platform' };
  // Without a demo account on this server, the button leads to the sign-in page instead of nowhere.
  const explore = signedIn || options?.demo === false
    ? <Button asChild variant="primary" size="lg"><Link to={signedIn ? '/app/city' : '/login'}>Explore Demo</Link></Button>
    : <Button variant="primary" size="lg" busy={demo.isPending} onClick={() => demo.mutate()}>Explore Demo</Button>;
  return (
    <div className="overflow-x-clip bg-bg">
      <a href="#main" className="sr-only z-50 rounded-md bg-primary px-4 py-2 font-medium text-bg focus:not-sr-only focus:fixed focus:top-3 focus:left-3">Skip to content</a>
      <Header access={access} />
      <main id="main">
        <LazyMotion features={domAnimation} strict>
          <Hero explore={explore} access={access} />
          <Introduction />
          <Views />
        </LazyMotion>
        <Features />
        <HowItWorks />
        <Technology />
        <Security />
        <section className={cn(wrap, 'flex flex-wrap items-end justify-between gap-x-16 gap-y-8 pt-8 pb-28')}>
          <div className="grid gap-4"><h2 className={h2}>Walk through Neo City</h2><p className={lead}>The demo account opens every screen and can change nothing. No registration, no email address.</p></div>
          <div className="flex flex-wrap gap-3">{explore}<Button asChild size="lg"><Link to={access.to}>{access.label}</Link></Button></div>
        </section>
      </main>
      <Footer access={access} />
    </div>
  );
}

const SECTIONS = [['#views', 'Capabilities'], ['#how', 'How it works'], ['#technology', 'Technology'], ['#security', 'Security']];
function Header({ access }) {
  const [solid, setSolid] = useState(false);
  useEffect(() => { const update = () => setSolid(scrollY > 24); update(); addEventListener('scroll', update, { passive: true }); return () => removeEventListener('scroll', update); }, []);
  return (
    <header className={cn('fixed inset-x-0 top-0 z-30 border-b transition-colors duration-200', solid ? 'border-line bg-bg/95' : 'border-transparent')}>
      <div className={cn(wrap, 'flex h-16 items-center gap-8')}>
        <Link to="/" aria-label="NEO CITY, home"><Brand /></Link>
        <nav aria-label="Page sections" className="ml-auto hidden gap-7 md:flex">{SECTIONS.map(([to, label]) => <a key={to} href={to} className="font-medium text-text/80 hover:text-text">{label}</a>)}</nav>
        <Button asChild className="max-md:ml-auto"><Link to={access.to}>{access.label}</Link></Button>
      </div>
    </header>
  );
}

const HOME = { azimuth: 0.5, polar: 1.3, distance: 900 };
const LAYERS = { buildings: true, roads: true, traffic: true, green: true };

// The live city is an extra: phones, data saving, reduced motion and devices without WebGL keep the picture.
function useLiveHero(reduced) {
  const [live, setLive] = useState(false);
  useEffect(() => {
    if (reduced || navigator.connection?.saveData || !matchMedia('(min-width: 64rem) and (pointer: fine)').matches || !webglAvailable()) return undefined;
    const start = () => setLive(true);
    const id = window.requestIdleCallback ? requestIdleCallback(start, { timeout: 2500 }) : setTimeout(start, 800);
    return () => (window.cancelIdleCallback ? cancelIdleCallback(id) : clearTimeout(id));
  }, [reduced]);
  return live;
}

function Hero({ explore, access }) {
  const reduced = useReducedMotion();
  const live = useLiveHero(reduced);
  const { data: city } = useHeroCity();
  const [shown, setShown] = useState(false);
  const rise = (delay) => ({ initial: reduced ? false : { opacity: 0, y: 18 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.7, delay, ease: [0.16, 1, 0.3, 1] } });
  return (
    <section className="relative flex min-h-[min(100svh,60rem)] flex-col justify-end">
      <div className="absolute inset-0" aria-hidden>
        <img src="/media/hero.webp" alt="" fetchPriority="high" width="1920" height="960" className="size-full object-cover object-[62%_50%]" />
        {live && city && <CityView city={city} home={HOME} orbit offset={-70} hour={20.5} dayOfYear={265} layers={LAYERS} quality="medium" notice={false} onReady={() => setTimeout(() => setShown(true), 400)} className={cn('absolute inset-0 transition-opacity duration-1000', shown ? 'opacity-100' : 'opacity-0')} label="Neo City at night" />}
        <div className="absolute inset-0 bg-[linear-gradient(to_top,var(--color-bg)_2%,rgb(7_11_20/0.72)_34%,rgb(7_11_20/0.1)_66%,rgb(7_11_20/0.55))]" />
      </div>
      <div className={cn(wrap, 'relative grid items-end gap-x-16 gap-y-8 pt-40 pb-14 sm:pb-20 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]')}>
        <h1 className="text-[clamp(2.6rem,7.4vw,6rem)] leading-[0.95] font-semibold tracking-[-0.035em]">
          {['UNDERSTAND.', 'SIMULATE.', 'OPTIMIZE.'].map((word, i) => <m.span key={word} className="block" {...rise(0.08 * i)}>{word}{' '}</m.span>)}
        </h1>
        <m.div className="grid gap-6" {...rise(0.3)}>
          <p className="max-w-[46ch] text-lg leading-relaxed text-text sm:text-[1.1875rem]">NEO CITY is a 3D digital twin of a whole city. See your city. Understand its systems. Shape its future.</p>
          <div className="flex flex-wrap gap-3">{explore}<Button asChild size="lg"><Link to={access.to}>{access.label}</Link></Button></div>
        </m.div>
      </div>
    </section>
  );
}

function Introduction() {
  const { data: city } = useHeroCity();
  const facts = city && [[city.districts.length, 'districts, each with its own architecture'], [city.buildings.length, 'buildings with floors, use, occupancy and energy demand'], [city.roads.length, 'road segments that carry modelled traffic'], [city.intersections.filter((n) => n.signalized).length, 'signalised intersections you can retime']];
  return (
    <section className={cn(wrap, 'grid gap-x-20 gap-y-12 py-24 sm:py-32 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]')}>
      <div className="grid content-start gap-6">
        <h2 className={h2}>One model behind every screen</h2>
        <p className={lead}>Traffic, energy and air quality usually live in separate tools that disagree with each other. In NEO CITY they are computed from the same buildings and the same streets, so a closed bridge shows up in travel times, in emissions and in the air of the district next to it.</p>
        <p className={lead}>The city you explore here is fictional and its data is synthetic. Every screen says so.</p>
      </div>
      <dl className="grid min-h-64 content-start">
        {facts?.map(([value, text]) => <div key={text} className="grid grid-cols-[6.5rem_1fr] items-baseline gap-6 border-b py-4 first:border-t"><dt className="order-2 text-muted">{text}</dt><dd className="num text-3xl font-semibold tracking-tight">{num(value)}</dd></div>)}
      </dl>
    </section>
  );
}

const VIEWS = [
  { key: 'day', name: 'Day', text: 'The city as it stands, with sun position and shadows for the hour you choose.' },
  { key: 'night', name: 'Night', text: 'After sunset, with street lights and lit windows. The vehicles still follow the modelled traffic.' },
  { key: 'traffic', name: 'Traffic', text: 'Congestion on every road, from free flow to standstill.' },
  { key: 'energy', name: 'Energy', text: 'Demand per square metre. Pale buildings use the most.' },
  { key: 'pollution', name: 'Air quality', text: 'Modelled PM2.5. Parks and wind lower it, traffic and industry raise it.' },
  { key: 'infrastructure', name: 'Infrastructure', text: 'Sensors by status, with hospitals, fire stations and other public buildings.' },
];
function Views() {
  const [active, setActive] = useState('night');
  const [seen, setSeen] = useState(['night']);
  const reduced = useReducedMotion();
  const show = (key) => { setActive(key); setSeen((s) => (s.includes(key) ? s : [...s, key])); };
  const view = VIEWS.find((v) => v.key === active);
  return (
    <section id="views" className="scroll-mt-16 border-y bg-panel">
      <div className={cn(wrap, 'grid grid-cols-[minmax(0,1fr)] gap-10 py-24 sm:py-28')}>
        <div className="flex flex-wrap items-end justify-between gap-x-16 gap-y-4"><h2 className={cn(h2, 'max-w-[18ch]')}>The same streets, six ways to read them</h2><p className={cn(lead, 'max-w-[44ch]')}>Switch the layer and keep your place. These are captures from the running application.</p></div>
        <div>
          <div role="group" aria-label="City view" className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-3">
            {VIEWS.map((v) => <button key={v.key} type="button" aria-pressed={v.key === active} onClick={() => show(v.key)} onPointerEnter={() => setSeen((s) => (s.includes(v.key) ? s : [...s, v.key]))} className="h-11 shrink-0 rounded-md px-4 text-lg font-medium text-muted transition-colors hover:text-text aria-pressed:bg-raised aria-pressed:text-text">{v.name}</button>)}
          </div>
          <figure>
            <div className="relative aspect-[16/10] overflow-hidden rounded-lg border bg-bg sm:aspect-[16/9]">
              {seen.map((key) => <img key={key} src={`/media/view-${key}.webp`} alt={key === active ? `Neo City, ${view.name.toLowerCase()} view` : ''} aria-hidden={key !== active} loading="lazy" width="1600" height="1000" className={cn('absolute inset-0 size-full object-cover transition-opacity duration-500', key === active ? 'opacity-100' : 'opacity-0')} />)}
            </div>
            <figcaption className="mt-4 min-h-12 text-lg text-muted" aria-live="polite">
              <AnimatePresence mode="wait" initial={false}><m.span key={active} className="block" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: reduced ? 0 : 0.15 }}>{view.text}</m.span></AnimatePresence>
            </figcaption>
          </figure>
        </div>
      </div>
    </section>
  );
}

const card = 'flex flex-col overflow-hidden rounded-lg border bg-panel';
const Copy = ({ title, children }) => <div className="grid gap-2 p-6"><h3 className="text-xl font-semibold tracking-tight">{title}</h3><p className="max-w-[56ch] text-[0.9375rem] leading-relaxed text-muted">{children}</p></div>;
function Features() {
  return (
    <section className={cn(wrap, 'grid gap-12 py-24 sm:py-32')}>
      <h2 className={cn(h2, 'max-w-[22ch] text-balance')}>From a single window to the whole network</h2>
      <div className="grid gap-5 lg:grid-cols-6">
        <article className={cn(card, 'lg:col-span-4')}>
          <img src="/media/explorer.webp" alt="The 3D explorer with a tower selected and its live details in a side panel" loading="lazy" width="1440" height="900" className="border-b" />
          <Copy title="3D city explorer">Select any building, road, junction or sensor and read what the model knows about it at that hour. Move the clock, change the layer, fly to a district.</Copy>
        </article>
        <article className={cn(card, 'lg:col-span-2')}>
          <div className="flex-1 border-b bg-bg p-6">
            <p className="ml-auto w-fit max-w-[85%] rounded-lg bg-raised px-4 py-2.5">What happens if traffic increases by 20%?</p>
            <p className="mt-5">I ran a 30-minute morning-peak simulation.</p>
            <ul className="mt-3 grid list-disc gap-1.5 pl-5 marker:text-muted">{['Average speed: 19.1 to 17.6 km/h', 'Average trip time: +5.9%', 'Queue delay per trip: +40.2%', 'Exhaust CO₂ in the period: +21.7%'].map((x) => <li key={x}>{x}</li>)}</ul>
            <p className="mt-3">Open it in the Simulation Center to see where the queues form.</p>
            <p className="mt-5 text-sm text-muted">A recorded answer, shortened. The question starts a real run of the traffic engine.</p>
          </div>
          <Copy title="NEO AI">Ask in plain language. It reads the city through a fixed set of tools, with your own permissions. Connect a language model, or use the built-in rule-based analyst.</Copy>
        </article>
        <article className={cn(card, 'lg:col-span-6 lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.7fr)]')}>
          <div className="grid content-center"><Copy title="Simulation center">Five engines answer what-if questions: traffic, energy, pollution, urban growth and evacuation. Each run is compared with the city as it is, stored with its parameters, and gives the same result every time you repeat it.</Copy></div>
          <img src="/media/simulation.webp" alt="A finished traffic simulation with the affected roads in 3D and a table of changes" loading="lazy" width="1440" height="900" className="h-full border-l object-cover object-left-top max-lg:border-t max-lg:border-l-0" />
        </article>
      </div>
      <dl className="grid gap-x-12 gap-y-8 sm:grid-cols-2 lg:grid-cols-4">
        {[['Live monitoring', 'Air, weather, noise, water, traffic and energy sensors with status, history and a map.'], ['Alerts', 'Raised when a threshold is crossed, assigned to a person, closed with a note.'], ['Reports', 'Dated copies of the records, exported as CSV or PDF.'], ['Infrastructure', 'Edit a road or add a building and the 3D city changes for everyone.']].map(([t, d]) => <div key={t} className="grid content-start gap-1.5 border-t pt-4"><dt className="text-lg font-semibold">{t}</dt><dd className="text-[0.9375rem] leading-relaxed text-muted">{d}</dd></div>)}
      </dl>
    </section>
  );
}

function HowItWorks() {
  const steps = [
    ['Understand', 'Open the twin at the current hour or any other. Find the road that slows the district down, the towers that draw the most power, the sensor that stopped reporting.'],
    ['Simulate', 'Describe the change: close a bridge, retime the signals, add solar, build three hundred homes. The simulation service computes it step by step, and you can pause, speed up or stop it.'],
    ['Optimize', 'Read the result against the current city, line up several scenarios side by side, and keep the one that works as a report.'],
  ];
  return (
    <section id="how" className="scroll-mt-16 border-t">
      <div className={cn(wrap, 'grid gap-x-20 gap-y-12 py-24 sm:py-32 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]')}>
        <h2 className={cn(h2, 'lg:sticky lg:top-28 lg:self-start')}>How it works</h2>
        <ol className="grid">{steps.map(([title, text]) => <li key={title} className="grid gap-x-10 gap-y-2 border-b py-8 first:pt-0 last:border-0 sm:grid-cols-[11rem_1fr]"><h3 className="text-2xl font-semibold tracking-tight">{title}</h3><p className={lead}>{text}</p></li>)}</ol>
      </div>
    </section>
  );
}

const Node = ({ title, children, className }) => <div className={cn('rounded-md border border-line-strong bg-surface px-4 py-3', className)}><p className="font-semibold">{title}</p><p className="text-sm text-muted">{children}</p></div>;
const Link2 = ({ children }) => <div className="flex items-center gap-3 py-2 pl-6 text-sm text-muted"><span className="h-9 w-px bg-line-strong" aria-hidden />{children}</div>;
function Technology() {
  return (
    <section id="technology" className="scroll-mt-16 border-y bg-panel">
      <div className={cn(wrap, 'grid gap-x-20 gap-y-12 py-24 sm:py-28 lg:grid-cols-2')}>
        <div className="grid content-start gap-6">
          <h2 className={h2}>Three parts, each doing one job</h2>
          <p className={lead}>The browser draws, the API decides who may do what, and the simulation service calculates. The city is generated from a seed, so the same seed always builds the same streets.</p>
          <p className={lead}>The 3D engine draws the whole city with instanced geometry and shaders instead of textures, measures its own frame time, and steps down in quality before it stutters. Without WebGL you get an interactive plan.</p>
        </div>
        <div className="grid content-start">
          <Node title="Web application">React, Three.js with React Three Fiber, TanStack Query, Zustand</Node>
          <Link2>HTTPS and an authenticated live channel</Link2>
          <Node title="API">Node.js, Express, Socket.IO, Zod, OpenAPI</Node>
          <Link2>Private network only</Link2>
          <div className="grid gap-3 sm:grid-cols-2"><Node title="Simulation service">Python, FastAPI, NumPy, SciPy</Node><Node title="Data">MongoDB for records, Redis for shared limits when you run several API instances</Node></div>
        </div>
      </div>
    </section>
  );
}

function Security() {
  const items = ['Passwords hashed with Argon2id, and two-step sign-in with recovery codes', 'Sessions in HttpOnly cookies that rotate, and end when a stolen one is reused', 'Every request checked against five roles on the server, live channel included', 'Every input validated before it reaches the database', 'Keys for AI providers never leave the server', 'An audit log of sign-ins and changes, with the person, the address and the request'];
  return (
    <section id="security" className={cn(wrap, 'grid scroll-mt-16 gap-x-20 gap-y-10 py-24 sm:py-32 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]')}>
      <div className="grid content-start gap-5"><h2 className={h2}>Access is decided on the server</h2><p className={cn(lead, 'max-w-[44ch]')}>The threat model, the measures and what they do not cover are written down in the project documentation.</p></div>
      <ul className="grid gap-x-12 gap-y-5 sm:grid-cols-2">{items.map((text) => <li key={text} className="flex gap-3 text-[0.9375rem] leading-relaxed"><Check className="mt-1 size-4 shrink-0 text-success" aria-hidden />{text}</li>)}</ul>
    </section>
  );
}

function Footer({ access }) {
  return (
    <footer className="border-t bg-panel">
      <div className={cn(wrap, 'grid gap-10 py-14 md:grid-cols-[1fr_auto]')}>
        <div className="grid max-w-[60ch] content-start gap-4"><Brand /><p className="text-muted">Neo City is fictional. All measurements, people and events shown in the platform are synthetic. The evacuation engine is a planning exercise, not a certified emergency system.</p></div>
        <nav aria-label="Footer" className="grid grid-cols-2 gap-x-14 gap-y-2.5 self-start">{[...SECTIONS.map(([to, text]) => <a key={to} href={to} className="text-muted hover:text-text">{text}</a>), <Link key="access" to={access.to} className="inline-flex items-center gap-1.5 text-muted hover:text-text">{access.label}<ArrowRight className="size-3.5" aria-hidden /></Link>, <Link key="register" to="/register" className="text-muted hover:text-text">Create an account</Link>]}</nav>
      </div>
    </footer>
  );
}
