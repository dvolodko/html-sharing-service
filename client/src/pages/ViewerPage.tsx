import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError, isTransient, wakeRetry, type ViewerMeta } from '../api';
import { ServerLoading, ServerUnavailable } from '../components/ServerWaking';
import { formatDate, shareLink, timeAgo } from '../format';
import { CopyButton } from '../components/CopyButton';
import { FullPageSpinner } from '../components/Guards';
import { ThemeToggle } from '../components/ThemeToggle';

/** Mirrors SANDBOX_FLAGS on the server. Never add allow-same-origin. */
const SANDBOX =
  'allow-scripts allow-popups allow-popups-to-escape-sandbox allow-forms allow-modals allow-downloads';

export function ViewerPage() {
  const { slug = '' } = useParams();
  const meta = useQuery({
    queryKey: ['viewer', slug],
    queryFn: () => api<{ file: ViewerMeta }>(`/v/${slug}`).then((r) => r.file),
    ...wakeRetry,
    // Check for newer versions every minute.
    refetchInterval: 60_000,
  });

  useEffect(() => {
    if (meta.data) document.title = `${meta.data.title} · HTML Share`;
    return () => {
      document.title = 'HTML Share';
    };
  }, [meta.data]);

  if (meta.isLoading) return <ServerLoading text="Відкриваю документ…" />;
  const err = meta.error;
  if (err instanceof ApiError && err.code === 'password_required') return <PasswordGate slug={slug} />;
  if (err instanceof ApiError && err.status === 404) return <Message title="Документ не знайдено" text="Можливо, його видалили або посилання неправильне." />;
  if (isTransient(err)) return <ServerUnavailable message={err!.message} onRetry={() => meta.refetch()} />;
  if (err || !meta.data) return <Message title="Не вдалося відкрити" text={err?.message ?? ''} />;
  return <Frame slug={slug} meta={meta.data} />;
}

function Frame({ slug, meta }: { slug: string; meta: ViewerMeta }) {
  const [src, setSrc] = useState<{ url: string; version: number } | null>(null);
  const [error, setError] = useState('');
  const [barHidden, setBarHidden] = useState(false);
  const frame = useRef<HTMLIFrameElement>(null);

  async function load() {
    try {
      setError('');
      setSrc(await api<{ url: string; version: number }>(`/v/${slug}/view-url`));
    } catch (e) {
      setError((e as Error).message);
    }
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug]);

  const outdated = src && meta.version > src.version;

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-surface">
      {!barHidden && (
        <div className="flex h-12 shrink-0 items-center gap-1 border-b border-slate-200 bg-surface px-2 text-sm sm:gap-3 sm:px-3">
          {meta.access === 'user' && (
            <Link to="/" className="btn-ghost btn-sm" title="До списку документів">
              ←
            </Link>
          )}
          <div className="min-w-0 flex-1">
            <div className="truncate font-medium">{meta.title}</div>
            <div className="truncate text-xs text-slate-500">
              {meta.author} · v{meta.version} · оновлено <span title={formatDate(meta.updatedAt)}>{timeAgo(meta.updatedAt)}</span>
            </div>
          </div>
          {outdated && (
            <button className="btn-primary btn-sm shrink-0 animate-pulse" onClick={load} title="Доступна нова версія — оновити">
              <span className="hidden sm:inline">Доступна нова версія — оновити</span>
              <span className="sm:hidden">Нова версія ↻</span>
            </button>
          )}
          {meta.access === 'user' && <CopyButton text={shareLink(slug)} label="Посилання" className="btn-ghost btn-sm max-sm:hidden" />}
          {meta.canManage && (
            <Link to={`/f/${slug}/manage`} className="btn-ghost btn-sm max-sm:hidden">
              Керувати
            </Link>
          )}
          <ThemeToggle className="btn-ghost btn-sm max-sm:hidden" />
          <button className="btn-ghost btn-sm max-sm:hidden" title="На весь екран" onClick={() => frame.current?.requestFullscreen?.()}>
            ⛶
          </button>
          <button className="btn-ghost btn-sm" title="Сховати панель" onClick={() => setBarHidden(true)}>
            ▴
          </button>
        </div>
      )}
      {barHidden && (
        <button
          className="fixed right-2 top-2 z-10 rounded-md bg-black/60 px-2 py-1 text-xs text-white opacity-40 hover:opacity-100"
          onClick={() => setBarHidden(false)}
          title="Показати панель"
        >
          ▾
        </button>
      )}
      {error ? (
        <Message title="Не вдалося завантажити документ" text={error} />
      ) : src ? (
        <div className="relative min-h-0 flex-1">
          <iframe
            ref={frame}
            key={src.url}
            src={src.url}
            title={meta.title}
            sandbox={SANDBOX}
            allow="fullscreen; clipboard-write"
            referrerPolicy="no-referrer"
            className="absolute inset-0 h-full w-full border-0"
          />
        </div>
      ) : (
        <FullPageSpinner />
      )}
    </div>
  );
}

function PasswordGate({ slug }: { slug: string }) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const qc = useQueryClient();

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const { file } = await api<{ file: ViewerMeta }>(`/v/${slug}/unlock`, { body: { password } });
      qc.setQueryData(['viewer', slug], file);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-full items-center justify-center p-4">
      <ThemeToggle className="btn-ghost fixed right-3 top-3 px-2" />
      <form onSubmit={submit} className="card w-full max-w-sm p-8">
        <div className="mb-6 text-center">
          <div className="mb-2 text-3xl">🔒</div>
          <h1 className="text-lg font-semibold">Документ захищено паролем</h1>
          <p className="mt-1 text-sm text-slate-500">Введіть пароль, який вам надіслали разом із посиланням.</p>
        </div>
        <input
          className="input mb-4 text-center font-mono tracking-wider"
          autoFocus
          autoComplete="off"
          placeholder="xxxx-xxxx-xxxx"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        {error && <p className="mb-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        <button className="btn-primary w-full" disabled={busy || !password.trim()}>
          {busy ? 'Перевірка…' : 'Відкрити'}
        </button>
        <p className="mt-5 text-center text-xs text-slate-400">
          Співробітник?{' '}
          <Link className="text-indigo-600 hover:underline" to={`/login?next=${encodeURIComponent(`/v/${slug}`)}`}>
            Увійти
          </Link>
        </p>
      </form>
    </div>
  );
}

function Message({ title, text }: { title: string; text: string }) {
  return (
    <div className="flex min-h-[50vh] flex-1 flex-col items-center justify-center gap-2 p-6 text-center">
      <h1 className="text-lg font-semibold">{title}</h1>
      <p className="text-sm text-slate-500">{text}</p>
    </div>
  );
}
