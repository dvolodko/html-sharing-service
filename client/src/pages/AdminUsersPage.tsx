import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, type Role, type User } from '../api';
import { formatDate, generateUserPassword, timeAgo } from '../format';
import { Modal } from '../components/Modal';
import { CopyButton } from '../components/CopyButton';
import { useToast } from '../components/Toast';
import { useMe } from '../auth';
import { PlusIcon } from '../components/PlusIcon';

type AdminUser = User & { fileCount: number };

const roleLabel: Record<Role, string> = { admin: 'Адміністратор', moderator: 'Модератор' };

export function AdminUsersPage() {
  const { data: me } = useMe();
  const qc = useQueryClient();
  const toast = useToast();
  const [creating, setCreating] = useState(false);
  const [resetting, setResetting] = useState<AdminUser | null>(null);
  const users = useQuery({
    queryKey: ['admin-users'],
    queryFn: () => api<{ users: AdminUser[] }>('/admin/users').then((r) => r.users),
  });
  const patch = useMutation({
    mutationFn: ({ id, body }: { id: string; body: Partial<Pick<User, 'role' | 'isActive' | 'displayName'>> }) =>
      api(`/admin/users/${id}`, { method: 'PATCH', body }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin-users'] });
      toast('Збережено');
    },
    onError: (e) => toast(e.message, 'error'),
  });

  function toggleActive(u: AdminUser) {
    if (u.isActive && !confirm(`Вимкнути ${u.displayName}? Користувача одразу буде виведено з системи.`)) return;
    patch.mutate({ id: u.id, body: { isActive: !u.isActive } });
  }

  return (
    <div>
      <div className="mb-6 flex items-center gap-3">
        <h1 className="mr-auto text-2xl font-semibold">Користувачі</h1>
        <button className="btn-primary" onClick={() => setCreating(true)}>
          <PlusIcon /> <span className="hidden sm:inline">Новий користувач</span>
          <span className="sm:hidden">Додати</span>
        </button>
      </div>
      {/* Table on wide screens, one card per user below md. */}
      <div className="card hidden md:block">
        <table className="w-full text-sm">
          <thead className="border-b border-slate-200 text-left text-xs uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-4 py-2.5 font-medium">Користувач</th>
              <th className="px-4 py-2.5 font-medium">Роль</th>
              <th className="px-4 py-2.5 font-medium">Документів</th>
              <th className="px-4 py-2.5 font-medium">Останній вхід</th>
              <th className="px-4 py-2.5" />
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {users.data?.map((u) => {
              const self = u.id === me?.id;
              return (
                <tr key={u.id} className={u.isActive ? '' : 'bg-slate-50 text-slate-400'}>
                  <td className="px-4 py-2.5">
                    <UserName u={u} />
                  </td>
                  <td className="px-4 py-2.5">
                    <RoleSelect u={u} self={self} onChange={(role) => patch.mutate({ id: u.id, body: { role } })} />
                  </td>
                  <td className="px-4 py-2.5">{u.fileCount}</td>
                  <td className="px-4 py-2.5" title={formatDate(u.lastLoginAt)}>
                    {u.lastLoginAt ? timeAgo(u.lastLoginAt) : 'ніколи'}
                  </td>
                  <td className="whitespace-nowrap px-4 py-2.5 text-right">
                    <UserActions u={u} self={self} onReset={() => setResetting(u)} onToggle={() => toggleActive(u)} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="card divide-y divide-slate-100 md:hidden">
        {users.data?.map((u) => {
          const self = u.id === me?.id;
          return (
            <div key={u.id} className={`space-y-3 p-4 ${u.isActive ? '' : 'bg-slate-50 text-slate-400'}`}>
              <div className="flex items-start justify-between gap-3">
                <UserName u={u} />
                <RoleSelect u={u} self={self} onChange={(role) => patch.mutate({ id: u.id, body: { role } })} />
              </div>
              <div className="text-xs text-slate-500">
                Документів: {u.fileCount} · Останній вхід: {u.lastLoginAt ? timeAgo(u.lastLoginAt) : 'ніколи'}
              </div>
              <div className="flex flex-wrap gap-2">
                <UserActions u={u} self={self} onReset={() => setResetting(u)} onToggle={() => toggleActive(u)} />
              </div>
            </div>
          );
        })}
      </div>
      <p className="mt-3 text-xs text-slate-500">
        Модератори додають і оновлюють власні документи та видають до них паролі. Адміністратори можуть керувати всіма документами й користувачами.
      </p>
      {creating && <CreateUserModal onClose={() => setCreating(false)} />}
      {resetting && <ResetPasswordModal user={resetting} onClose={() => setResetting(null)} />}
    </div>
  );
}

function UserName({ u }: { u: AdminUser }) {
  return (
    <div className="min-w-0">
      <div className="font-medium">
        {u.displayName} {!u.isActive && <span className="badge bg-slate-200 text-slate-600">вимкнено</span>}
      </div>
      <div className="truncate text-xs text-slate-500">@{u.username}</div>
    </div>
  );
}

function RoleSelect({ u, self, onChange }: { u: AdminUser; self: boolean; onChange: (role: Role) => void }) {
  return (
    <select className="input w-auto shrink-0 py-1" value={u.role} disabled={self} onChange={(e) => onChange(e.target.value as Role)}>
      <option value="moderator">{roleLabel.moderator}</option>
      <option value="admin">{roleLabel.admin}</option>
    </select>
  );
}

function UserActions({ u, self, onReset, onToggle }: { u: AdminUser; self: boolean; onReset: () => void; onToggle: () => void }) {
  return (
    <>
      <button className="btn-secondary btn-sm md:mr-2" onClick={onReset}>
        Скинути пароль
      </button>
      {!self && (
        <button className={u.isActive ? 'btn-danger btn-sm' : 'btn-secondary btn-sm'} onClick={onToggle}>
          {u.isActive ? 'Вимкнути' : 'Увімкнути'}
        </button>
      )}
    </>
  );
}

function PasswordField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <div className="flex flex-wrap gap-2">
      <input className="input min-w-0 flex-1 basis-48 font-mono" value={value} onChange={(e) => onChange(e.target.value)} minLength={8} autoComplete="new-password" />
      <button type="button" className="btn-secondary btn-sm" onClick={() => onChange(generateUserPassword())}>
        Згенерувати
      </button>
      <CopyButton text={value} />
    </div>
  );
}

function CreateUserModal({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [form, setForm] = useState({ username: '', displayName: '', role: 'moderator' as Role, password: generateUserPassword() });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api('/admin/users', { body: form });
      qc.invalidateQueries({ queryKey: ['admin-users'] });
      toast(`Користувача @${form.username} створено. Не забудьте передати йому пароль.`);
      onClose();
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <Modal title="Новий користувач" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <div>
          <label className="label">Ім’я (видно як автор)</label>
          <input className="input" autoFocus value={form.displayName} onChange={(e) => setForm({ ...form, displayName: e.target.value })} />
        </div>
        <div>
          <label className="label">Логін</label>
          <input
            className="input"
            placeholder="латиницею, напр. o.petrenko"
            value={form.username}
            onChange={(e) => setForm({ ...form, username: e.target.value.toLowerCase() })}
          />
        </div>
        <div>
          <label className="label">Роль</label>
          <select className="input" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as Role })}>
            <option value="moderator">{roleLabel.moderator}</option>
            <option value="admin">{roleLabel.admin}</option>
          </select>
        </div>
        <div>
          <label className="label">Пароль (мінімум 8 символів)</label>
          <PasswordField value={form.password} onChange={(password) => setForm({ ...form, password })} />
        </div>
        {error && <p className="text-sm text-red-600">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-secondary" onClick={onClose}>
            Скасувати
          </button>
          <button className="btn-primary" disabled={busy || !form.username || !form.displayName || form.password.length < 8}>
            Створити
          </button>
        </div>
      </form>
    </Modal>
  );
}

function ResetPasswordModal({ user, onClose }: { user: AdminUser; onClose: () => void }) {
  const toast = useToast();
  const [password, setPassword] = useState(generateUserPassword());
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await api(`/admin/users/${user.id}/reset-password`, { body: { password } });
      toast(`Пароль для @${user.username} змінено. Усі його сесії завершено.`);
      onClose();
    } catch (err) {
      toast((err as Error).message, 'error');
      setBusy(false);
    }
  }
  return (
    <Modal title={`Новий пароль для ${user.displayName}`} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <PasswordField value={password} onChange={setPassword} />
        <p className="text-xs text-slate-500">Скопіюйте пароль і передайте користувачу. Його поточні сесії буде завершено.</p>
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-secondary" onClick={onClose}>
            Скасувати
          </button>
          <button className="btn-primary" disabled={busy || password.length < 8}>
            Зберегти пароль
          </button>
        </div>
      </form>
    </Modal>
  );
}
