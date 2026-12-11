import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError, wakeRetry, type User } from './api';

export function useMe() {
  return useQuery({
    queryKey: ['me'],
    queryFn: async () => {
      try {
        return (await api<{ user: User }>('/auth/me')).user;
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) return null;
        throw e;
      }
    },
    staleTime: 5 * 60 * 1000,
    ...wakeRetry,
  });
}

export function useLogout() {
  const qc = useQueryClient();
  return async () => {
    await api('/auth/logout', { method: 'POST' }).catch(() => {});
    qc.clear();
    qc.setQueryData(['me'], null);
  };
}
