import { useEffect } from 'react';
import { io } from 'socket.io-client';
import { create } from 'zustand';
import { refreshSession } from '@/lib/api.js';
import { invalidate, queryClient } from '@/lib/query.js';
import { toast } from './toasts.js';

// status: connecting | live | offline
export const useLive = create(() => ({ status: 'connecting', telemetry: null, roads: {}, sensors: {}, sensorsAt: null }));

let socket = null;
const wanted = new Map(); // subscription key -> { payload, count, onReady }
const subscribe = ({ payload, onReady }) => socket.emit('subscribe', payload, () => onReady?.());

export function connectLive() {
  if (socket) return;
  socket = io({ transports: ['websocket', 'polling'], reconnectionDelayMax: 15e3 });
  socket.on('connect', () => {
    useLive.setState({ status: 'live' });
    for (const entry of wanted.values()) subscribe(entry);
  });
  socket.on('disconnect', (reason) => {
    useLive.setState({ status: 'offline' });
    // The server ends the connection when the session changes, and does not reconnect on its own.
    if (reason === 'io server disconnect') refreshSession().then((ok) => ok && socket?.connect());
  });
  socket.on('connect_error', async (error) => {
    useLive.setState({ status: 'offline' });
    if (error.message === 'UNAUTHENTICATED' && (await refreshSession())) setTimeout(() => socket?.connect(), 1000);
  });
  socket.on('telemetry', (t) => {
    useLive.setState({ telemetry: t, roads: Object.fromEntries(t.roads.map(([code, congestion, speed, vehicles, volume]) => [code, { congestion, speed, vehicles, volume }])) });
    queryClient.setQueriesData({ predicate: ({ queryKey: [path] }) => /^\/cities\/[^/]+\/overview$/.test(path) }, (old) => old && {
      ...old, data: { ...old.data, at: t.at, weather: t.weather, traffic: t.traffic, energy: { ...old.data.energy, ...t.energy }, air: { ...old.data.air, ...t.air } },
    });
  });
  socket.on('sensors', ({ at, readings }) => useLive.setState({ sensorsAt: at, sensors: Object.fromEntries(readings.map(([code, value, status]) => [code, { value, status }])) }));
  socket.on('city:changed', () => invalidate('/cities', '/buildings', '/roads', '/intersections', '/sensors', '/assets', '/traffic', '/energy', '/districts'));
  socket.on('alert', (alert) => {
    invalidate('/alerts', '/notifications', '/cities');
    if (alert.status === 'open' && ['high', 'critical'].includes(alert.severity)) toast({ tone: 'danger', title: alert.title, body: alert.message, link: `/app/alerts?alert=${alert.code}` });
  });
}
export function disconnectLive() {
  socket?.close();
  socket = null;
  wanted.clear();
  useLive.setState({ status: 'connecting', telemetry: null, roads: {}, sensors: {}, sensorsAt: null });
}

// `onReady` runs after every (re)subscription, to fetch what happened before it.
export function useChannel(channel, id, onReady) {
  useEffect(() => {
    if (channel === 'simulation' && !id) return undefined;
    const key = `${channel}:${id ?? ''}`;
    const payload = id ? { channel, id } : { channel };
    const entry = wanted.get(key) ?? { payload, count: 0, onReady };
    entry.count += 1;
    wanted.set(key, entry);
    if (entry.count === 1 && socket?.connected) subscribe(entry);
    return () => {
      entry.count -= 1;
      if (entry.count) return;
      wanted.delete(key);
      if (socket?.connected) socket.emit('unsubscribe', payload);
    };
  }, [channel, id, onReady]);
}

export function useSocketEvent(event, handler) {
  useEffect(() => {
    const current = socket;
    current?.on(event, handler);
    return () => { current?.off(event, handler); };
  }, [event, handler]);
}
