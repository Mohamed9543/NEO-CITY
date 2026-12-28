import { createBrowserRouter, Navigate } from 'react-router-dom';
import { AppShell } from './shell.jsx';
import { Root, RouteError } from './root.jsx';
import NotFound from '@/pages/not-found.jsx';

// A page is a separate chunk, so the 3D engine and the charts load only where they are used.
const page = (load) => async () => ({ Component: (await load()).default });

export const appRoutes = [
  { index: true, lazy: page(() => import('@/pages/overview.jsx')), handle: { title: 'Overview' } },
  { path: 'city', lazy: page(() => import('@/pages/city.jsx')), handle: { title: '3D city', immersive: true } },
  { path: 'monitoring', lazy: page(() => import('@/pages/monitoring.jsx')), handle: { title: 'Live monitoring' } },
  { path: 'traffic', lazy: page(() => import('@/pages/traffic.jsx')), handle: { title: 'Traffic' } },
  { path: 'energy', lazy: page(() => import('@/pages/energy.jsx')), handle: { title: 'Energy' } },
  { path: 'environment', lazy: page(() => import('@/pages/environment.jsx')), handle: { title: 'Environment' } },
  { path: 'simulations', lazy: page(() => import('@/pages/simulations.jsx')), handle: { title: 'Simulation center' } },
  { path: 'simulations/compare', lazy: page(() => import('@/pages/simulation-compare.jsx')), handle: { title: 'Compare simulations' } },
  { path: 'simulations/:id', lazy: page(() => import('@/pages/simulation.jsx')), handle: { title: 'Simulation' } },
  { path: 'ai', lazy: page(() => import('@/pages/ai.jsx')), handle: { title: 'NEO AI' } },
  { path: 'reports', lazy: page(() => import('@/pages/reports.jsx')), handle: { title: 'Analytics and reports' } },
  { path: 'infrastructure', lazy: page(() => import('@/pages/infrastructure.jsx')), handle: { title: 'Infrastructure' } },
  { path: 'alerts', lazy: page(() => import('@/pages/alerts.jsx')), handle: { title: 'Alerts' } },
  { path: 'admin', lazy: page(() => import('@/pages/admin.jsx')), handle: { title: 'Administration', permission: 'admin:users' } },
  { path: 'settings', lazy: page(() => import('@/pages/settings.jsx')), handle: { title: 'Settings' } },
  { path: '*', Component: NotFound, handle: { title: 'Page not found' } },
];

export const router = createBrowserRouter([
  {
    Component: Root, ErrorBoundary: RouteError, HydrateFallback: () => null,
    children: [
      { path: '/', lazy: page(() => import('@/pages/landing.jsx')), handle: { title: 'Understand. Simulate. Optimize.' } },
      { path: '/login', lazy: page(() => import('@/pages/auth/login.jsx')), handle: { title: 'Sign in' } },
      { path: '/register', lazy: page(() => import('@/pages/auth/register.jsx')), handle: { title: 'Create an account' } },
      { path: '/forgot-password', lazy: page(() => import('@/pages/auth/forgot-password.jsx')), handle: { title: 'Reset your password' } },
      { path: '/reset-password', lazy: page(() => import('@/pages/auth/reset-password.jsx')), handle: { title: 'Choose a new password' } },
      { path: '/verify-email', lazy: page(() => import('@/pages/auth/verify-email.jsx')), handle: { title: 'Verify your email' } },
      { path: '/app', Component: AppShell, ErrorBoundary: RouteError, children: appRoutes },
      { path: '/dashboard', element: <Navigate to="/app" replace /> },
      { path: '*', Component: NotFound, handle: { title: 'Page not found' } },
    ],
  },
]);
