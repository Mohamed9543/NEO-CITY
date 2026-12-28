import { create } from 'zustand';
import { api, hasSession, setSignedOutHandler } from '@/lib/api.js';
import { queryClient } from '@/lib/query.js';

// status: loading | in | out
export const useAuth = create(() => ({ status: 'loading', user: null }));

export const setUser = (user) => useAuth.setState({ user, status: 'in' });
function clear() {
  queryClient.clear();
  useAuth.setState({ user: null, status: 'out' });
}
setSignedOutHandler(clear);

export async function loadUser() {
  if (!hasSession()) return clear();
  try {
    setUser((await api.get('/auth/me')).data.user);
  } catch (error) {
    if (error.status === 0 || error.status >= 500) useAuth.setState({ status: 'error' });
    else clear();
  }
}
export async function signOut() {
  await api.post('/auth/logout').catch(() => {});
  clear();
}
// The server enforces permissions. This only decides which controls are worth showing.
export const useCan = (permission) => useAuth((s) => s.user?.permissions.includes(permission) ?? false);
export const useCitySlug = () => useAuth((s) => s.user?.preferences.defaultCity ?? 'neo-city');
