import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Link, Route, Routes, useLocation } from 'react-router';
import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import './index.css';
import { ApiError } from './api';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ToastProvider } from './components/Toast';
import { Layout } from './components/Layout';
import { RequireAuth } from './components/Guards';
import { LoginPage } from './pages/LoginPage';
import { FilesPage } from './pages/FilesPage';
import { ViewerPage } from './pages/ViewerPage';
import { ManagePage } from './pages/ManagePage';
import { AdminUsersPage } from './pages/AdminUsersPage';
import { AuditPage } from './pages/AuditPage';
import { AccountPage } from './pages/AccountPage';

/**
 * Session ended (logout in another tab, password reset, account disabled):
 * forget the user, and RequireAuth redirects to /login?next=<current page>.
 * Viewer-password errors use other codes and are not affected.
 */
function onApiError(error: unknown) {
  if (error instanceof ApiError && error.status === 401 && error.code === 'unauthorized') {
    queryClient.setQueryData(['me'], null);
  }
}

const queryClient = new QueryClient({
  queryCache: new QueryCache({ onError: onApiError }),
  mutationCache: new MutationCache({ onError: onApiError }),
  defaultOptions: { queries: { refetchOnWindowFocus: true, staleTime: 15_000 } },
});

function NotFound() {
  return (
    <div className="flex min-h-full flex-col items-center justify-center gap-3">
      <h1 className="text-xl font-semibold">Сторінку не знайдено</h1>
      <Link to="/" className="btn-secondary">
        На головну
      </Link>
    </div>
  );
}

function AppRoutes() {
  const location = useLocation();
  return (
    <ErrorBoundary resetKey={location.pathname}>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        {/* Public: authorized by session or by the document's viewer password. */}
        <Route path="/v/:slug" element={<ViewerPage />} />
        <Route
          element={
            <RequireAuth>
              <Layout />
            </RequireAuth>
          }
        >
          <Route index element={<FilesPage />} />
          <Route path="/f/:slug/manage" element={<ManagePage />} />
          <Route path="/account" element={<AccountPage />} />
          <Route path="/admin/users" element={<RequireAuth admin><AdminUsersPage /></RequireAuth>} />
          <Route path="/admin/audit" element={<RequireAuth admin><AuditPage /></RequireAuth>} />
        </Route>
        <Route path="*" element={<NotFound />} />
      </Routes>
    </ErrorBoundary>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <BrowserRouter>
          <AppRoutes />
        </BrowserRouter>
      </ToastProvider>
    </QueryClientProvider>
  </StrictMode>,
);
