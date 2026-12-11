import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router';
import { useMe } from '../auth';
import { ServerLoading, ServerUnavailable } from './ServerWaking';

export function FullPageSpinner({ text = 'Завантаження…' }: { text?: string }) {
  return (
    <div className="flex h-full min-h-[50vh] items-center justify-center text-sm text-slate-500">
      <span className="mr-2 inline-block h-4 w-4 animate-spin rounded-full border-2 border-slate-300 border-t-indigo-600" />
      {text}
    </div>
  );
}

export function RequireAuth({ children, admin }: { children: ReactNode; admin?: boolean }) {
  const { data: me, isLoading, error, refetch } = useMe();
  const location = useLocation();
  if (isLoading) return <ServerLoading text="Підключення до сервера…" />;
  if (error) return <ServerUnavailable message={error.message} onRetry={() => refetch()} />;
  if (!me) return <Navigate to={`/login?next=${encodeURIComponent(location.pathname + location.search)}`} replace />;
  if (admin && me.role !== 'admin') return <Navigate to="/" replace />;
  return <>{children}</>;
}
