import { useEffect, useState } from 'react';

// Tokens arrive after the # so they never reach server logs. Read once, then remove it from the address bar.
export function useLinkToken() {
  const [token] = useState(() => new URLSearchParams(window.location.hash.slice(1)).get('token') ?? '');
  useEffect(() => { if (window.location.hash) window.history.replaceState(window.history.state, '', window.location.pathname); }, []);
  return token;
}
