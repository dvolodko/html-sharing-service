import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Link, Route, Routes } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import './index.css';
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

const queryClient = new QueryClient({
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

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <BrowserRouter>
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
        </BrowserRouter>
      </ToastProvider>
    </QueryClientProvider>
  </StrictMode>,
);
