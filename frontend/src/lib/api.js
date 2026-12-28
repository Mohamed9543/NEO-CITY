const BASE = '/api/v1';

export class ApiError extends Error {
  constructor(status, { code = 'NETWORK', message = 'The server cannot be reached. Check your connection and try again.', details } = {}) {
    super(message);
    Object.assign(this, { status, code, details });
  }
  // Field name -> message, for showing errors next to inputs.
  get fields() {
    return Object.fromEntries((this.details ?? []).map((d) => [d.field, d.message]));
  }
}

const cookie = (name) => document.cookie.split('; ').find((c) => c.startsWith(`${name}=`))?.slice(name.length + 1);
// The session cookies are HttpOnly. This readable one only tells us that a session may exist.
export const hasSession = () => Boolean(cookie('nc_csrf'));

let onSignedOut = () => {};
export const setSignedOutHandler = (fn) => { onSignedOut = fn; };

let refreshing = null;
export const refreshSession = () => (refreshing ??= fetch(`${BASE}/auth/refresh`, { method: 'POST', credentials: 'same-origin' })
  .then((r) => r.ok, () => false).finally(() => { refreshing = null; }));

export function toQuery(params) {
  const entries = Object.entries(params ?? {}).filter(([, v]) => v !== undefined && v !== null && v !== '' && v !== false);
  return entries.length ? `?${new URLSearchParams(entries)}` : '';
}

async function send(method, path, { params, body, retried } = {}) {
  let response;
  try {
    response = await fetch(`${BASE}${path}${toQuery(params)}`, {
      method, credentials: 'same-origin',
      headers: { ...(body !== undefined && { 'Content-Type': 'application/json' }), ...(method !== 'GET' && cookie('nc_csrf') && { 'X-CSRF-Token': decodeURIComponent(cookie('nc_csrf')) }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0);
  }
  const json = await response.json().catch(() => null);
  if (response.ok) return { data: json?.data, meta: json?.meta };
  const error = new ApiError(response.status, json?.error ?? { code: 'SERVER', message: 'Something went wrong on the server. Try again in a moment.' });
  if (response.status === 401 && ['UNAUTHENTICATED', 'SESSION_ENDED'].includes(error.code) && !retried && hasSession()) {
    if (await refreshSession()) return send(method, path, { params, body, retried: true });
    onSignedOut();
  }
  throw error;
}

export const api = {
  get: (path, params) => send('GET', path, { params }),
  post: (path, body = {}) => send('POST', path, { body }),
  patch: (path, body) => send('PATCH', path, { body }),
  delete: (path) => send('DELETE', path),
};

// Saves a file from the API. A plain link would fail once the short access cookie has expired.
export async function download(path, filename) {
  let response = await fetch(`${BASE}${path}`, { credentials: 'same-origin' }).catch(() => { throw new ApiError(0); });
  if (response.status === 401 && (await refreshSession())) response = await fetch(`${BASE}${path}`, { credentials: 'same-origin' });
  if (!response.ok) throw new ApiError(response.status, (await response.json().catch(() => null))?.error);
  const url = URL.createObjectURL(await response.blob());
  Object.assign(document.createElement('a'), { href: url, download: filename }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10e3);
  return { data: null };
}
