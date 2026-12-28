import { keepPreviousData, QueryClient, useMutation, useQuery } from '@tanstack/react-query';
import { api } from './api.js';
import { toast } from '@/stores/toasts.js';

export const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 15e3, refetchOnWindowFocus: true, retry: (count, error) => count < 2 && (error.status === 0 || error.status >= 500) } },
});

// Keys are [path, params], so everything under a path can be refreshed by its prefix.
export const invalidate = (...prefixes) => queryClient.invalidateQueries({ predicate: ({ queryKey: [path] }) => prefixes.some((p) => String(path).startsWith(p)) });

export function useGet(path, params, { withMeta, ...options } = {}) {
  return useQuery({
    queryKey: [path, params ?? null], queryFn: () => api.get(path, params), enabled: Boolean(path),
    placeholderData: keepPreviousData, select: withMeta ? undefined : selectData, ...options,
  });
}
const selectData = (r) => r.data;

// `send` receives the mutate argument. Errors without their own handler become a toast.
export function useSend(send, { refresh = [], success, onSuccess, onError, ...options } = {}) {
  return useMutation({
    mutationFn: async (input) => (await send(input)).data,
    onSuccess: (data, input) => {
      if (refresh.length) invalidate(...refresh);
      if (success) toast({ tone: 'success', title: typeof success === 'function' ? success(data, input) : success });
      return onSuccess?.(data, input);
    },
    onError: onError ?? ((error) => toast({ tone: 'danger', title: 'That did not work', body: error.message })),
    ...options,
  });
}
