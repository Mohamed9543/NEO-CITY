import { create } from 'zustand';

let next = 1;
export const useToasts = create(() => ({ items: [] }));
export const dismissToast = (id) => useToasts.setState((s) => ({ items: s.items.filter((t) => t.id !== id) }));
export function toast(item) {
  useToasts.setState((s) => ({ items: [...s.items.slice(-2), { id: next++, tone: 'info', ...item }] }));
}
