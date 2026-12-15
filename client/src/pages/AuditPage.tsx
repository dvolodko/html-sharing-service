import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router';
import { api, type AuditItem } from '../api';
import { formatDate } from '../format';

const ACTIONS: Record<string, string> = {
  login: 'Вхід',
  login_failed: 'Невдалий вхід',
  password_change: 'Зміна власного пароля',
  password_reset: 'Скидання пароля',
  user_create: 'Створено користувача',
  user_update: 'Змінено користувача',
  file_create: 'Додано документ',
  file_rename: 'Перейменовано документ',
  file_delete: 'Видалено документ',
  version_upload: 'Нова версія',
  version_restore: 'Відновлено версію',
  key_create: 'Створено пароль доступу',
  key_revoke: 'Відкликано пароль доступу',
  key_regenerate: 'Перегенеровано пароль доступу',
  key_delete: 'Видалено пароль доступу',
  key_reveal: 'Переглянуто пароль доступу',
  token_create: 'Створено API-токен',
  token_revoke: 'Відкликано API-токен',
  token_rotate: 'Замінено API-токен',
  viewer_unlock: 'Відкрито за паролем',
  viewer_unlock_failed: 'Невірний пароль доступу',
};

function describeMeta(m: Record<string, unknown> | null | undefined) {
  if (!m) return '';
  const parts: string[] = [];
  if (m.number) parts.push(`v${m.number}`);
  if (m.from && typeof m.from === 'number') parts.push(`з v${m.from}`);
  if (m.from && typeof m.from === 'string') parts.push(`було: «${m.from}»`);
  if (m.label) parts.push(`«${m.label}»`);
  if (m.username) parts.push(`@${m.username}`);
  if (m.role) parts.push(`роль: ${m.role === 'admin' ? 'адміністратор' : m.role === 'moderator' ? 'модератор' : m.role}`);
  if (m.isActive !== undefined) parts.push(m.isActive ? 'увімкнено' : 'вимкнено');
  return parts.join(' · ');
}

interface AuditFilterOptions {
  groups: { key: string; label: string }[];
  users: { id: string; displayName: string; username: string }[];
  files: { id: string; title: string }[];
}

const FILTER_KEYS = ['group', 'user', 'file', 'from', 'to'] as const;

/** Local calendar day (YYYY-MM-DD) to the instant it starts; `nextDay` gives the end of that day. */
function dayStart(day: string, nextDay = false) {
  const d = new Date(`${day}T00:00`);
  if (nextDay) d.setDate(d.getDate() + 1);
  return d.toISOString();
}

export function AuditPage() {
  const [params, setParams] = useSearchParams();
  const f = Object.fromEntries(FILTER_KEYS.map((k) => [k, params.get(k) ?? ''])) as Record<(typeof FILTER_KEYS)[number], string>;
  const active = FILTER_KEYS.some((k) => f[k]);
  const options = useQuery({
    queryKey: ['audit-filters'],
    queryFn: () => api<AuditFilterOptions>('/admin/audit/filters'),
    staleTime: 60_000,
  });

  function setFilter(key: (typeof FILTER_KEYS)[number], value: string) {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true });
  }

  const query = new URLSearchParams({ limit: '100' });
  if (f.group) query.set('group', f.group);
  if (f.user) query.set('user', f.user);
  if (f.file) query.set('file', f.file);
  if (f.from) query.set('from', dayStart(f.from));
  if (f.to) query.set('to', dayStart(f.to, true));

  const q = useInfiniteQuery({
    queryKey: ['audit', query.toString()],
    initialPageParam: '',
    queryFn: ({ pageParam }) => {
      const qs = new URLSearchParams(query);
      if (pageParam) qs.set('before', pageParam);
      return api<{ items: AuditItem[] }>(`/admin/audit?${qs}`).then((r) => r.items);
    },
    getNextPageParam: (last) => (last.length === 100 ? last[last.length - 1].createdAt : undefined),
  });
  const items = q.data?.pages.flat() ?? [];

  return (
    <div>
      <h1 className="mb-6 text-2xl font-semibold">Журнал подій</h1>
      <div className="card mb-4 grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-[1.2fr_1fr_1.2fr_auto_auto]">
        <label className="block">
          <span className="label">Подія</span>
          <select className="input" value={f.group} onChange={(e) => setFilter('group', e.target.value)}>
            <option value="">Усі події</option>
            {options.data?.groups.map((g) => (
              <option key={g.key} value={g.key}>
                {g.label}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="label">Хто</span>
          <select className="input" value={f.user} onChange={(e) => setFilter('user', e.target.value)}>
            <option value="">Усі співробітники</option>
            {options.data?.users.map((u) => (
              <option key={u.id} value={u.id}>
                {u.displayName} (@{u.username})
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="label">Документ</span>
          <select className="input" value={f.file} onChange={(e) => setFilter('file', e.target.value)}>
            <option value="">Усі документи</option>
            {options.data?.files.map((d) => (
              <option key={d.id} value={d.id}>
                {d.title}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="label">З дати</span>
          <input type="date" className="input" value={f.from} max={f.to || undefined} onChange={(e) => setFilter('from', e.target.value)} />
        </label>
        <label className="block">
          <span className="label">По дату</span>
          <input type="date" className="input" value={f.to} min={f.from || undefined} onChange={(e) => setFilter('to', e.target.value)} />
        </label>
        {active && (
          <div className="flex items-center justify-between gap-3 sm:col-span-2 lg:col-span-5">
            <span className="text-xs text-slate-500">
              {q.isLoading ? 'Пошук…' : `Знайдено: ${items.length}${q.hasNextPage ? '+' : ''}`}
            </span>
            <button className="btn-ghost btn-sm" onClick={() => setParams(new URLSearchParams(), { replace: true })}>
              Скинути фільтри
            </button>
          </div>
        )}
      </div>
      <div className="card">
        {/* One card per event below md. */}
        <ul className="divide-y divide-slate-100 text-sm md:hidden">
          {items.map((i) => {
            const details = describeMeta(i.meta);
            return (
              <li key={i.id} className={`space-y-1 px-4 py-3 ${i.action.endsWith('_failed') ? 'bg-red-50/50' : ''}`}>
                <div className="flex items-baseline justify-between gap-3">
                  <span className="font-medium">{ACTIONS[i.action] ?? i.action}</span>
                  <span className="shrink-0 text-xs text-slate-500">{formatDate(i.createdAt)}</span>
                </div>
                {i.fileTitle && <div className="break-words">{i.fileTitle}</div>}
                {details && <div className="break-words text-slate-500">{details}</div>}
                <div className="text-xs text-slate-500">
                  {i.actorLabel || '—'}
                  {i.ip && <span className="text-slate-400"> · {i.ip}</span>}
                </div>
              </li>
            );
          })}
        </ul>
        <table className="hidden w-full text-sm md:table">
          <thead className="border-b border-slate-200 text-left text-xs uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-4 py-2.5 font-medium">Час</th>
              <th className="px-4 py-2.5 font-medium">Подія</th>
              <th className="px-4 py-2.5 font-medium">Хто</th>
              <th className="px-4 py-2.5 font-medium">Документ</th>
              <th className="px-4 py-2.5 font-medium">Деталі</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {items.map((i) => (
              <tr key={i.id} className={i.action.endsWith('_failed') ? 'bg-red-50/50' : ''}>
                <td className="whitespace-nowrap px-4 py-2 text-slate-500">{formatDate(i.createdAt)}</td>
                <td className="px-4 py-2 font-medium">{ACTIONS[i.action] ?? i.action}</td>
                <td className="px-4 py-2">
                  {i.actorLabel || '—'}
                  {i.ip && <div className="text-xs text-slate-400">{i.ip}</div>}
                </td>
                <td className="px-4 py-2">{i.fileTitle || '—'}</td>
                <td className="px-4 py-2 text-slate-500">{describeMeta(i.meta)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {q.isLoading && <p className="p-4 text-sm text-slate-500">Завантаження…</p>}
        {!q.isLoading && items.length === 0 && (
          <p className="p-4 text-sm text-slate-500">{active ? 'За цими фільтрами подій немає.' : 'Подій ще немає.'}</p>
        )}
      </div>
      {q.hasNextPage && (
        <button className="btn-secondary mt-4" disabled={q.isFetchingNextPage} onClick={() => q.fetchNextPage()}>
          Завантажити ще
        </button>
      )}
    </div>
  );
}
