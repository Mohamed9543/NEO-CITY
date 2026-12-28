import { useEffect } from 'react';
import { Outlet, ScrollRestoration, useMatches, useRouteError } from 'react-router-dom';
import { Button } from '@/components/ui/button.jsx';
import { Toaster } from '@/components/ui/toaster.jsx';
import { TooltipProvider } from '@/components/ui/tooltip.jsx';
import { useAuth } from '@/stores/auth.js';

export function Root() {
  const title = useMatches().at(-1)?.handle?.title;
  const reduced = useAuth((s) => s.user?.preferences.reducedMotion);
  useEffect(() => { document.title = title ? `${title} | NEO CITY` : 'NEO CITY'; }, [title]);
  useEffect(() => { document.documentElement.classList.toggle('reduce-motion', Boolean(reduced)); }, [reduced]);
  return <TooltipProvider><Outlet /><Toaster /><ScrollRestoration /></TooltipProvider>;
}

export function RouteError() {
  const error = useRouteError();
  const stale = /dynamically imported module|Importing a module/i.test(error?.message ?? '');
  useEffect(() => { console.error(error); }, [error]);
  return (
    <main className="grid min-h-[60dvh] place-content-center justify-items-center gap-2 px-6 text-center" role="alert">
      <h1 className="text-xl font-semibold">{stale ? 'NEO CITY was updated' : 'This page stopped working'}</h1>
      <p className="max-w-prose text-muted">{stale ? 'Reload to get the current version.' : 'Reload the page. If it happens again, tell your administrator what you were doing.'}</p>
      <Button variant="primary" className="mt-3" onClick={() => window.location.reload()}>Reload</Button>
    </main>
  );
}
