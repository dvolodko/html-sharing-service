import { useState, type FormEvent } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { api, type User } from '../api';
import { useMe } from '../auth';
import { ThemeToggle } from '../components/ThemeToggle';
import { InlineWaking } from '../components/ServerWaking';

export function LoginPage() {
  const { data: me } = useMe();
  const [params] = useSearchParams();
  const next = params.get('next')?.startsWith('/') ? params.get('next')! : '/';
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  if (me) return <Navigate to={next} replace />;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const { user } = await api<{ user: User }>('/auth/login', { body: { username, password } });
      qc.setQueryData(['me'], user);
      navigate(next, { replace: true });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-full items-center justify-center p-4">
      <ThemeToggle className="btn-ghost fixed right-3 top-3 px-2" />
      <form onSubmit={submit} className="card w-full max-w-sm p-8">
        <div className="mb-6 flex flex-col items-center gap-2 text-center">
          <img src="/favicon.svg" alt="" className="h-10 w-10" />
          <h1 className="text-xl font-semibold">HTML Share</h1>
          <p className="text-sm text-slate-500">Вхід для співробітників</p>
        </div>
        <label className="label" htmlFor="u">
          Логін
        </label>
        <input id="u" className="input mb-4" autoComplete="username" autoFocus value={username} onChange={(e) => setUsername(e.target.value)} />
        <label className="label" htmlFor="p">
          Пароль
        </label>
        <input
          id="p"
          type="password"
          className="input mb-4"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        {error && <p className="mb-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        <button className="btn-primary w-full" disabled={busy || !username || !password}>
          {busy ? 'Вхід…' : 'Увійти'}
        </button>
        <InlineWaking active={busy} />
        <p className="mt-4 text-center text-xs text-slate-400">Облікові записи створює адміністратор.</p>
      </form>
    </div>
  );
}
