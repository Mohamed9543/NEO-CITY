import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, setSignedOutHandler, toQuery } from '@/lib/api.js';

const reply = (status, body) => new Response(JSON.stringify(body), { status });
const expired = () => reply(401, { error: { code: 'UNAUTHENTICATED', message: 'Sign in' } });

beforeEach(() => { document.cookie = 'nc_csrf=a%3Db; path=/'; });
afterEach(() => { vi.unstubAllGlobals(); setSignedOutHandler(() => {}); });

describe('api client', () => {
  it('renews an expired session once for parallel requests, then repeats them', async () => {
    let fresh = false;
    const fetch = vi.fn(async (url) => {
      if (url.endsWith('/auth/refresh')) { await new Promise((r) => setTimeout(r, 5)); fresh = true; return reply(200, {}); }
      return fresh ? reply(200, { data: url }) : expired();
    });
    vi.stubGlobal('fetch', fetch);
    const results = await Promise.all([api.get('/a'), api.get('/b')]);
    expect(results.map((r) => r.data)).toEqual(['/api/v1/a', '/api/v1/b']);
    expect(fetch.mock.calls.filter(([url]) => url.endsWith('/auth/refresh'))).toHaveLength(1);
  });

  it('reports the end of the session when it cannot be renewed', async () => {
    const ended = vi.fn();
    setSignedOutHandler(ended);
    vi.stubGlobal('fetch', vi.fn(async () => expired()));
    await expect(api.get('/a')).rejects.toMatchObject({ status: 401 });
    expect(ended).toHaveBeenCalledOnce();
  });

  it('sends the CSRF token with changes only, and maps field errors', async () => {
    const fetch = vi.fn(async () => reply(422, { error: { code: 'VALIDATION', message: 'Check the form', details: [{ field: 'email', message: 'Not an email' }] } }));
    vi.stubGlobal('fetch', fetch);
    const error = await api.post('/x', {}).catch((e) => e);
    expect(error.fields).toEqual({ email: 'Not an email' });
    expect(fetch.mock.calls[0][1].headers['X-CSRF-Token']).toBe('a=b');
    await api.get('/x').catch(() => {});
    expect(fetch.mock.calls[1][1].headers).not.toHaveProperty('X-CSRF-Token');
  });

  it('leaves empty filters out of the query', () => {
    expect(toQuery({ q: '', page: 2, status: undefined, zero: 0 })).toBe('?page=2&zero=0');
  });
});
