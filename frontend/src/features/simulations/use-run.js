import { useCallback } from 'react';
import { invalidate, queryClient, useGet } from '@/lib/query.js';
import { useChannel, useSocketEvent } from '@/stores/live.js';

// One run with its frames. Frames arrive over the socket while the engine is working and are read back from storage afterwards.
export function useRun(ref) {
  const path = `/simulations/${ref}/results`;
  const query = useGet(path, null, { staleTime: 60e3, placeholderData: undefined });
  const id = query.data?.simulation.id;
  useChannel('simulation', id, useCallback(() => {
    if (['queued', 'running', 'paused'].includes(queryClient.getQueryData([path, null])?.data.simulation.status)) invalidate(path);
  }, [path]));
  useSocketEvent('simulation:progress', useCallback((event) => {
    if (event.id !== id) return;
    let gap = false;
    queryClient.setQueryData([path, null], (old) => {
      if (!old) return old;
      const { frames, simulation } = old.data;
      gap = event.offset > frames.length;
      if (gap) return old;
      return { ...old, data: { ...old.data, simulation: { ...simulation, status: event.status === 'completed' ? 'running' : event.status, progress: event.progress }, frames: event.frames.length ? [...frames.slice(0, event.offset), ...event.frames] : frames } };
    });
    if (gap) invalidate(path); // events were missed, so read everything again
  }, [id, path]));
  useSocketEvent('simulation:finished', useCallback((event) => { if (event.id === id) invalidate('/simulations'); }, [id]));
  return query;
}
