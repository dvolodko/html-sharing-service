import { useState, type FormEvent } from 'react';
import { api } from '../api';
import { useToast } from '../components/Toast';
import { useMe } from '../auth';
import { ApiTokensSection } from '../components/ApiTokens';

export function AccountPage() {
  const { data: me } = useMe();
  const toast = useToast();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [repeat, setRepeat] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (next !== repeat) return setError('Паролі не збігаються');
    setBusy(true);
    setError('');
    try {
      await api('/auth/change-password', { body: { currentPassword: current, newPassword: next } });
      toast('Пароль змінено. Інші пристрої виведено з системи.');
      setCurrent('');
      setNext('');
      setRepeat('');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="mb-1 text-2xl font-semibold">Обліковий запис</h1>
        <p className="text-sm text-slate-500">
          {me?.displayName} · @{me?.username}
        </p>
      </div>
      <form onSubmit={submit} className="card max-w-md space-y-4 p-6">
        <h2 className="font-semibold">Змінити пароль</h2>
        <div>
          <label className="label">Поточний пароль</label>
          <input type="password" className="input" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} />
        </div>
        <div>
          <label className="label">Новий пароль (мінімум 8 символів)</label>
          <input type="password" className="input" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} />
        </div>
        <div>
          <label className="label">Повторіть новий пароль</label>
          <input type="password" className="input" autoComplete="new-password" value={repeat} onChange={(e) => setRepeat(e.target.value)} />
        </div>
        {error && <p className="text-sm text-red-600">{error}</p>}
        <button className="btn-primary" disabled={busy || !current || next.length < 8}>
          Змінити пароль
        </button>
      </form>
      <ApiTokensSection />
    </div>
  );
}
