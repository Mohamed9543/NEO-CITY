import { useEffect, useMemo } from 'react';

// Frees GPU memory when a value made with useMemo is replaced or the scene closes.
export function useDisposable(create, deps) {
  const value = useMemo(create, deps); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { for (const item of [value].flat()) item?.dispose?.(); }, [value]);
  return value;
}
