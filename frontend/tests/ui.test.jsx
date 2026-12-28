import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TooltipProvider } from '@/components/ui/tooltip.jsx';
import { Confirm } from '@/components/ui/overlay.jsx';
import { changeOf, mainResult } from '@/features/simulations/outcome.jsx';
import { queryClient } from '@/lib/query.js';
import { RichText } from '@/pages/ai.jsx';
import Alerts from '@/pages/alerts.jsx';
import Login from '@/pages/auth/login.jsx';
import { useAuth } from '@/stores/auth.js';

const show = (path, element, more = []) => render(<QueryClientProvider client={queryClient}><TooltipProvider><RouterProvider router={createMemoryRouter([{ path, element }, ...more], { initialEntries: [path] })} /></TooltipProvider></QueryClientProvider>);
// answers: { 'GET /alerts': data | (body) => [status, json] }
function server(answers) {
  const fetch = vi.fn(async (url, { method = 'GET', body } = {}) => {
    const path = url.replace('/api/v1', '').split('?')[0];
    const answer = answers[`${method} ${path}`];
    if (answer === undefined) return new Response(JSON.stringify({ error: { code: 'NOT_FOUND', message: `No answer for ${method} ${path}` } }), { status: 404 });
    const [status, json] = typeof answer === 'function' ? answer(body && JSON.parse(body)) : [200, { data: answer, meta: { page: 1, pages: 1, total: answer.length, limit: 15 } }];
    return new Response(JSON.stringify(json), { status });
  });
  vi.stubGlobal('fetch', fetch);
  return fetch;
}
const user = (permissions) => ({ status: 'in', user: { id: 'u1', name: 'Test', role: 'OPERATOR', permissions, preferences: { units: 'metric', notifications: {} } }, permissions });

beforeEach(() => { queryClient.clear(); queryClient.setDefaultOptions({ queries: { ...queryClient.getDefaultOptions().queries, retry: false } }); });
afterEach(() => { vi.unstubAllGlobals(); useAuth.setState({ status: 'out', user: null, permissions: [] }); });

describe('simulation results', () => {
  it('judges a change by the direction that is better', () => {
    expect(changeOf({ baseline: 20, scenario: 18, better: 'higher' })).toMatchObject({ text: '−10.0%', tone: 'danger' });
    expect(changeOf({ baseline: 20, scenario: 18, better: 'lower' }).tone).toBe('success');
    expect(changeOf({ baseline: 20, scenario: 20.001, better: 'lower' })).toMatchObject({ text: 'No change', tone: 'neutral' });
    expect(changeOf({ baseline: 0, scenario: 3, better: 'lower' }).tone).toBe('danger');
    expect(changeOf({ baseline: null, scenario: 3 })).toBeNull();
  });
  it('leads with the first indicator that moved', () => {
    expect(mainResult([{ key: 'a', baseline: 5, scenario: 5 }, { key: 'b', baseline: 5, scenario: 6 }]).key).toBe('b');
    expect(mainResult([{ key: 'a', baseline: 5, scenario: 5 }]).key).toBe('a');
    expect(mainResult(undefined)).toBeUndefined();
  });
});

describe('assistant text', () => {
  it('renders lists and emphasis, and never HTML', () => {
    const { container } = render(<RichText text={'First **bold** line\n\n- one\n- two <img src=x onerror=alert(1)>\n\nEnd'} />);
    expect(container.querySelectorAll('p')).toHaveLength(2);
    expect(container.querySelectorAll('li')).toHaveLength(2);
    expect(container.querySelector('strong')).toHaveTextContent('bold');
    expect(container.querySelector('img')).toBeNull();
  });
});

describe('confirmation', () => {
  it('acts only after the second step, and stays open when the action fails', async () => {
    const act = vi.fn().mockRejectedValueOnce(new Error('no')).mockResolvedValueOnce();
    render(<TooltipProvider><Confirm title="Archive it?" body="It disappears." action="Archive" onConfirm={act} trigger={(open) => <button type="button" onClick={open}>Start</button>} /></TooltipProvider>);
    await userEvent.click(screen.getByText('Start'));
    expect(act).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Archive' }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Archive' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(act).toHaveBeenCalledTimes(2);
  });
});

describe('sign-in', () => {
  it('asks for a code when the account has two-step sign-in, then opens the app', async () => {
    const fetch = server({
      'GET /auth/options': () => [200, { data: { registration: false, demo: false } }],
      'POST /auth/login': (body) => (body.code === '123456' ? [200, { data: { user: user([]).user, permissions: [] } }] : [401, { error: { code: 'MFA_REQUIRED', message: 'Enter your code' } }]),
    });
    show('/login', <Login />, [{ path: '/app', element: <p>Inside</p> }]);
    await userEvent.type(screen.getByLabelText('Email'), 'a@b.test');
    await userEvent.type(screen.getByLabelText('Password'), 'a long password');
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    await userEvent.type(await screen.findByLabelText('Verification code'), '123456');
    await userEvent.click(screen.getByRole('button', { name: 'Verify' }));
    expect(await screen.findByText('Inside')).toBeInTheDocument();
    expect(fetch.mock.calls.filter(([, o]) => o?.method === 'POST')).toHaveLength(2);
    expect(screen.queryByText('Explore the demo')).toBeNull();
  });
});

describe('alerts', () => {
  const alert = { id: '1', code: 'AL-1', title: 'Pump stopped', severity: 'high', status: 'open', category: 'sensor', district: 'DT', source: { kind: 'sensor', code: 'SN-001' }, assignee: null, history: [{ action: 'raised', by: 'City model', at: new Date().toISOString() }], createdAt: new Date().toISOString() };
  const answers = { 'GET /alerts': [alert], 'GET /alerts/AL-1': alert, 'GET /alerts/summary': { high: 1 }, 'GET /alerts/assignees': [{ id: 'u1', name: 'Test' }] };

  it('lets an operator resolve an alert with a note', async () => {
    useAuth.setState(user(['alerts:read', 'alerts:manage']));
    let sent;
    server({ ...answers, 'PATCH /alerts/AL-1/resolve': (body) => { sent = body; return [200, { data: { ...alert, status: 'resolved' } }]; } });
    show('/app/alerts', <Alerts />);
    await userEvent.click(await screen.findByRole('button', { name: 'Pump stopped' }));
    const drawer = await screen.findByRole('dialog');
    await userEvent.type(await within(drawer).findByLabelText('Note'), 'Fuse replaced');
    await userEvent.click(within(drawer).getByRole('button', { name: 'Resolve' }));
    await waitFor(() => expect(sent).toEqual({ note: 'Fuse replaced' }));
  });

  it('shows a reader the detail without the controls', async () => {
    useAuth.setState(user(['alerts:read']));
    server(answers);
    show('/app/alerts', <Alerts />);
    await userEvent.click(await screen.findByRole('button', { name: 'Pump stopped' }));
    const drawer = await screen.findByRole('dialog');
    expect(await within(drawer).findByText(/by City model/)).toBeInTheDocument();
    expect(within(drawer).queryByRole('button', { name: 'Resolve' })).toBeNull();
  });

  it('explains an empty list and a failed one', async () => {
    useAuth.setState(user(['alerts:read']));
    server({ ...answers, 'GET /alerts': [] });
    const { unmount } = show('/app/alerts', <Alerts />);
    expect(await screen.findByText('No alerts match')).toBeInTheDocument();
    unmount(); queryClient.clear();
    server({ 'GET /alerts/summary': {}, 'GET /alerts': () => [500, { error: { code: 'INTERNAL', message: 'Broken' } }] });
    show('/app/alerts', <Alerts />);
    expect(await screen.findByText('Broken')).toBeInTheDocument();
  });
});
