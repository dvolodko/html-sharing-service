import { useInfiniteQuery } from '@tanstack/react-query';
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

export function AuditPage() {
  const q = useInfiniteQuery({
    queryKey: ['audit'],
    initialPageParam: '',
    queryFn: ({ pageParam }) =>
      api<{ items: AuditItem[] }>(`/admin/audit?limit=100${pageParam ? `&before=${encodeURIComponent(pageParam)}` : ''}`).then((r) => r.items),
    getNextPageParam: (last) => (last.length === 100 ? last[last.length - 1].createdAt : undefined),
  });
  const items = q.data?.pages.flat() ?? [];

  return (
    <div>
      <h1 className="mb-6 text-2xl font-semibold">Журнал подій</h1>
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
        {!q.isLoading && items.length === 0 && <p className="p-4 text-sm text-slate-500">Подій ще немає.</p>}
      </div>
      {q.hasNextPage && (
        <button className="btn-secondary mt-4" disabled={q.isFetchingNextPage} onClick={() => q.fetchNextPage()}>
          Завантажити ще
        </button>
      )}
    </div>
  );
}
