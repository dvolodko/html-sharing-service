import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError, type AccessKey, type FileDetails, type Version } from '../api';
import { formatBytes, formatDate, shareLink, shareText, timeAgo } from '../format';
import { CopyButton } from '../components/CopyButton';
import { Dropzone } from '../components/Dropzone';
import { Modal } from '../components/Modal';
import { useToast } from '../components/Toast';
import { FullPageSpinner } from '../components/Guards';
import { PlusIcon } from '../components/PlusIcon';
import { Icon } from '../components/Icon';

export function ManagePage() {
  const { slug = '' } = useParams();
  const details = useQuery({
    queryKey: ['file', slug],
    queryFn: () => api<{ file: FileDetails }>(`/files/${slug}`).then((r) => r.file),
    retry: (n, e) => !(e instanceof ApiError && e.status < 500) && n < 2,
  });

  if (details.isLoading) return <FullPageSpinner />;
  if (details.error || !details.data) {
    return <p className="text-red-600">{details.error?.message ?? 'Не знайдено'}</p>;
  }
  const file = details.data;

  return (
    <div className="space-y-6">
      <Header file={file} />
      {file.canManage ? (
        <>
          <UpdateSection file={file} />
          <AccessSection file={file} />
          <VersionsSection file={file} />
          <DangerSection file={file} />
        </>
      ) : (
        <div className="card p-5 text-sm text-slate-600">
          Документом керує автор ({file.author?.displayName}) або адміністратор. Ви можете його переглядати.
          <VersionsSection file={file} readOnly />
        </div>
      )}
    </div>
  );
}

function Header({ file }: { file: FileDetails }) {
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(file.title);
  const qc = useQueryClient();
  const toast = useToast();
  const rename = useMutation({
    mutationFn: () => api(`/files/${file.slug}`, { method: 'PATCH', body: { title } }),
    onSuccess: () => {
      setEditing(false);
      qc.invalidateQueries({ queryKey: ['file', file.slug] });
      qc.invalidateQueries({ queryKey: ['files'] });
      toast('Назву змінено');
    },
    onError: (e) => toast(e.message, 'error'),
  });

  return (
    <div>
      <Link to="/" className="-ml-1 inline-flex items-center gap-1.5 rounded-md py-1 pl-1 pr-2 text-sm font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-800">
        <Icon name="back" size={18} />
        Документи
      </Link>
      <div className="mt-2 flex flex-wrap items-start gap-3">
        {editing ? (
          <form
            className="flex min-w-0 flex-1 flex-wrap gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              rename.mutate();
            }}
          >
            <input className="input min-w-0 flex-1 basis-60 text-lg font-semibold" value={title} onChange={(e) => setTitle(e.target.value)} autoFocus />
            <button className="btn-primary" disabled={!title.trim() || rename.isPending}>
              Зберегти
            </button>
            <button type="button" className="btn-secondary" onClick={() => setEditing(false)}>
              Скасувати
            </button>
          </form>
        ) : (
          <h1 className="min-w-0 flex-1 break-words text-2xl font-semibold">
            {file.title}
            {file.canManage && (
              <button className="btn-ghost btn-sm ml-2 align-middle" onClick={() => setEditing(true)} title="Перейменувати">
                ✎
              </button>
            )}
          </h1>
        )}
        <Link to={`/v/${file.slug}`} className="btn-primary">
          Відкрити
        </Link>
      </div>
      <p className="mt-1 text-sm text-slate-500">
        {file.author?.displayName} · v{file.versionCount} · оновлено {timeAgo(file.updatedAt)} · {formatBytes(file.sizeBytes)}
      </p>
      <div className="mt-4 flex items-center gap-2 rounded-lg border border-slate-200 bg-surface p-2 pl-3">
        <span className="hidden text-xs font-medium uppercase tracking-wide text-slate-400 sm:inline">Постійне посилання</span>
        <code className="min-w-0 flex-1 truncate text-sm text-slate-700">{shareLink(file.slug)}</code>
        <CopyButton text={shareLink(file.slug)} />
      </div>
    </div>
  );
}

function Section({ title, subtitle, children, actions }: { title: string; subtitle?: string; children: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <section className="card p-5">
      <div className="mb-4 flex items-start gap-3">
        <div className="flex-1">
          <h2 className="font-semibold">{title}</h2>
          {subtitle && <p className="mt-0.5 text-sm text-slate-500">{subtitle}</p>}
        </div>
        {actions}
      </div>
      {children}
    </section>
  );
}

function UpdateSection({ file }: { file: FileDetails }) {
  const [picked, setPicked] = useState<File | null>(null);
  const [note, setNote] = useState('');
  const qc = useQueryClient();
  const toast = useToast();
  const upload = useMutation({
    mutationFn: () => {
      const form = new FormData();
      form.append('file', picked!);
      if (note.trim()) form.append('note', note.trim());
      return api<{ number: number }>(`/files/${file.slug}/versions`, { form });
    },
    onSuccess: (r) => {
      setPicked(null);
      setNote('');
      qc.invalidateQueries({ queryKey: ['file', file.slug] });
      qc.invalidateQueries({ queryKey: ['versions', file.slug] });
      qc.invalidateQueries({ queryKey: ['files'] });
      toast(`Опубліковано версію ${r.number}. Посилання не змінилось.`);
    },
    onError: (e) => toast(e.message, 'error'),
  });

  return (
    <Section title="Оновити документ" subtitle="Нова версія одразу з’явиться за тим самим посиланням у всіх, хто його має.">
      <div className="space-y-3">
        <Dropzone file={picked} onFile={setPicked} hint="Перетягніть нову версію HTML-файлу сюди" />
        {picked && (
          <div className="flex flex-wrap gap-2">
            <input className="input flex-1" placeholder="Що змінилось (необов’язково)" value={note} onChange={(e) => setNote(e.target.value)} />
            <button className="btn-primary" disabled={upload.isPending} onClick={() => upload.mutate()}>
              {upload.isPending ? 'Публікація…' : 'Опублікувати версію'}
            </button>
            <button className="btn-secondary" onClick={() => setPicked(null)}>
              Скасувати
            </button>
          </div>
        )}
      </div>
    </Section>
  );
}

function AccessSection({ file }: { file: FileDetails }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [creating, setCreating] = useState(false);
  const [revealed, setRevealed] = useState<{ label: string; password: string; again?: boolean } | null>(null);
  const [revealing, setRevealing] = useState<string | null>(null);

  async function showPassword(key: AccessKey) {
    setRevealing(key.id);
    try {
      const { password } = await api<{ password: string }>(`/files/${file.slug}/keys/${key.id}/password`);
      setRevealed({ label: key.label, password, again: true });
    } catch (e) {
      toast((e as Error).message, 'error');
    } finally {
      setRevealing(null);
    }
  }
  const keys = useQuery({
    queryKey: ['keys', file.slug],
    queryFn: () => api<{ keys: AccessKey[] }>(`/files/${file.slug}/keys`).then((r) => r.keys),
  });
  const refresh = () => qc.invalidateQueries({ queryKey: ['keys', file.slug] });

  const action = useMutation({
    mutationFn: ({ key, op }: { key: AccessKey; op: 'revoke' | 'regenerate' | 'delete' }) =>
      op === 'delete'
        ? api(`/files/${file.slug}/keys/${key.id}`, { method: 'DELETE' })
        : api<{ password?: string }>(`/files/${file.slug}/keys/${key.id}/${op}`, { method: 'POST' }),
    onSuccess: (res, { key, op }) => {
      refresh();
      if (op === 'regenerate') setRevealed({ label: key.label, password: (res as { password: string }).password });
      if (op === 'revoke') toast(`Доступ «${key.label}» відкликано`);
    },
    onError: (e) => toast(e.message, 'error'),
  });

  const active = keys.data?.filter((k) => !k.revokedAt) ?? [];
  const revoked = keys.data?.filter((k) => k.revokedAt) ?? [];

  return (
    <Section
      title="Доступ за паролем"
      subtitle="Для людей без облікового запису. Створюйте окремий пароль для кожної людини чи групи, щоб за потреби відкликати лише його."
      actions={
        <button className="btn-primary btn-sm" onClick={() => setCreating(true)}>
          <PlusIcon size={14} /> Новий пароль
        </button>
      }
    >
      {keys.isLoading ? (
        <p className="text-sm text-slate-500">Завантаження…</p>
      ) : keys.data?.length === 0 ? (
        <p className="rounded-lg bg-slate-50 px-4 py-3 text-sm text-slate-500">
          Паролів ще немає. Документ бачать лише співробітники, які увійшли в систему.
        </p>
      ) : (
        <div className="divide-y divide-slate-100 rounded-lg border border-slate-200">
          {[...active, ...revoked].map((k) => (
            <div key={k.id} className={`flex flex-wrap items-center gap-3 px-4 py-2.5 ${k.revokedAt ? 'bg-slate-50 text-slate-400' : ''}`}>
              <div className="min-w-0 flex-1 basis-56">
                <div className="font-medium">
                  {k.label}{' '}
                  {k.revokedAt ? (
                    <span className="badge bg-slate-200 text-slate-600">відкликано</span>
                  ) : (
                    <span className="badge bg-emerald-50 text-emerald-700">активний</span>
                  )}
                </div>
                <div className="text-xs text-slate-500">
                  створено {formatDate(k.createdAt)} · {k.lastUsedAt ? `останній вхід ${timeAgo(k.lastUsedAt)}` : 'ще не використовувався'}
                  {k.useCount ? ` · входів: ${k.useCount}` : ''}
                </div>
                {!k.revokedAt && !k.canReveal && (
                  <div className="mt-0.5 text-xs text-amber-800">Цей пароль створено до появи перегляду, тож показати його не можна. Щоб надіслати доступ ще раз, згенеруйте новий.</div>
                )}
              </div>
              {!k.revokedAt && k.canReveal && (
                <button className="btn-secondary btn-sm" disabled={revealing === k.id} onClick={() => showPassword(k)}>
                  <Icon name="eye" size={14} /> Показати доступ
                </button>
              )}
              {!k.revokedAt && (
                <button
                  className="btn-danger btn-sm"
                  onClick={() => confirm(`Відкликати доступ «${k.label}»? Усі, хто відкрив документ з цим паролем, одразу втратять доступ.`) && action.mutate({ key: k, op: 'revoke' })}
                >
                  Відкликати
                </button>
              )}
              <button
                className="btn-secondary btn-sm"
                onClick={() =>
                  confirm(`Згенерувати новий пароль для «${k.label}»? Старий пароль перестане працювати.`) &&
                  action.mutate({ key: k, op: 'regenerate' })
                }
              >
                {k.revokedAt ? 'Відновити з новим паролем' : 'Новий пароль'}
              </button>
              {k.revokedAt && (
                <button className="btn-ghost btn-sm" title="Видалити зі списку" onClick={() => action.mutate({ key: k, op: 'delete' })}>
                  ✕
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {creating && (
        <CreateKeyModal
          slug={file.slug}
          onClose={() => setCreating(false)}
          onCreated={(label, password) => {
            setCreating(false);
            refresh();
            setRevealed({ label, password });
          }}
        />
      )}
      {revealed && <PasswordReveal file={file} {...revealed} onClose={() => setRevealed(null)} />}
    </Section>
  );
}

function CreateKeyModal({ slug, onClose, onCreated }: { slug: string; onClose: () => void; onCreated: (label: string, password: string) => void }) {
  const [label, setLabel] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const r = await api<{ password: string; key: AccessKey }>(`/files/${slug}/keys`, { body: { label } });
      onCreated(r.key.label, r.password);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }
  return (
    <Modal title="Новий пароль доступу" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <div>
          <label className="label" htmlFor="kl">
            Для кого
          </label>
          <input id="kl" className="input" autoFocus placeholder="Напр. «Олег, бухгалтерія» або «Підрядник»" value={label} onChange={(e) => setLabel(e.target.value)} />
          <p className="mt-1 text-xs text-slate-500">Мітка видна лише вам і допоможе зрозуміти, чий доступ відкликати.</p>
        </div>
        {error && <p className="text-sm text-red-600">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-secondary" onClick={onClose}>
            Скасувати
          </button>
          <button className="btn-primary" disabled={!label.trim() || busy}>
            Створити
          </button>
        </div>
      </form>
    </Modal>
  );
}

function PasswordReveal({
  file,
  label,
  password,
  again,
  onClose,
}: {
  file: FileDetails;
  label: string;
  password: string;
  /** Showing an existing password (not a freshly created one). */
  again?: boolean;
  onClose: () => void;
}) {
  return (
    <Modal title={`Доступ для «${label}»`} onClose={onClose}>
      <div className="space-y-4">
        {!again && (
          <div className="rounded-lg bg-indigo-50 px-3 py-2 text-sm text-indigo-700">
            Надішліть посилання й пароль людині. Пізніше їх можна знову відкрити кнопкою «Показати доступ».
          </div>
        )}
        <div>
          <div className="label">Посилання</div>
          <div className="flex gap-2">
            <code className="input min-w-0 truncate">{shareLink(file.slug)}</code>
            <CopyButton text={shareLink(file.slug)} />
          </div>
        </div>
        <div>
          <div className="label">Пароль</div>
          <div className="flex gap-2">
            <code className="input min-w-0 font-mono text-base tracking-wider">{password}</code>
            <CopyButton text={password} />
          </div>
        </div>
        <CopyButton text={shareText(file.slug, file.title, password)} label="Скопіювати посилання + пароль" className="btn-primary w-full" />
        <button className="btn-secondary w-full" onClick={onClose}>
          Готово
        </button>
      </div>
    </Modal>
  );
}

function VersionsSection({ file, readOnly }: { file: FileDetails; readOnly?: boolean }) {
  const qc = useQueryClient();
  const toast = useToast();
  const versions = useQuery({
    queryKey: ['versions', file.slug],
    queryFn: () => api<{ versions: Version[] }>(`/files/${file.slug}/versions`).then((r) => r.versions),
  });
  const restore = useMutation({
    mutationFn: (n: number) => api<{ number: number }>(`/files/${file.slug}/versions/${n}/restore`, { method: 'POST' }),
    onSuccess: (r, n) => {
      qc.invalidateQueries({ queryKey: ['versions', file.slug] });
      qc.invalidateQueries({ queryKey: ['file', file.slug] });
      qc.invalidateQueries({ queryKey: ['files'] });
      toast(`Версію ${n} відновлено як версію ${r.number}`);
    },
    onError: (e) => toast(e.message, 'error'),
  });

  async function preview(n: number) {
    const win = window.open('', '_blank');
    try {
      const { url } = await api<{ url: string }>(`/files/${file.slug}/versions/${n}/view-url`);
      if (win) win.location.href = url;
    } catch (e) {
      win?.close();
      toast((e as Error).message, 'error');
    }
  }

  const body = (
    <div className="divide-y divide-slate-100 rounded-lg border border-slate-200">
      {versions.data?.map((v) => (
        <div key={v.number} className="flex flex-wrap items-center gap-3 px-4 py-2.5 text-sm">
          <span className={`badge ${v.isCurrent ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-700'}`}>v{v.number}</span>
          <div className="min-w-0 flex-1 basis-40">
            <div className="truncate">
              {v.note || v.originalFilename || '—'}
              {v.isCurrent && <span className="ml-2 text-xs text-indigo-600">поточна</span>}
            </div>
            <div className="text-xs text-slate-500">
              {formatDate(v.createdAt)} · {v.uploadedBy?.displayName ?? '—'} · {formatBytes(v.sizeBytes)}
            </div>
          </div>
          <button className="btn-ghost btn-sm" onClick={() => preview(v.number)}>
            Переглянути
          </button>
          {!readOnly && !v.isCurrent && (
            <button
              className="btn-secondary btn-sm"
              disabled={restore.isPending}
              onClick={() => confirm(`Зробити версію ${v.number} поточною? Буде створено нову версію з її вмістом.`) && restore.mutate(v.number)}
            >
              Відновити
            </button>
          )}
        </div>
      ))}
    </div>
  );

  if (readOnly) return <div className="mt-4">{body}</div>;
  return (
    <Section title="Історія версій" subtitle="Відновлення старої версії створює нову, тож історія не губиться.">
      {versions.isLoading ? <p className="text-sm text-slate-500">Завантаження…</p> : body}
    </Section>
  );
}

function DangerSection({ file }: { file: FileDetails }) {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const toast = useToast();
  const del = useMutation({
    mutationFn: () => api(`/files/${file.slug}`, { method: 'DELETE' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['files'] });
      qc.invalidateQueries({ queryKey: ['authors'] });
      toast('Документ видалено');
      navigate('/');
    },
    onError: (e) => toast(e.message, 'error'),
  });
  return (
    <section className="flex flex-wrap items-center gap-3 rounded-xl border border-red-200 bg-surface p-5">
      <div className="flex-1">
        <h2 className="font-semibold text-red-700">Видалити документ</h2>
        <p className="text-sm text-slate-500">Посилання перестане працювати для всіх, а паролі буде відкликано.</p>
      </div>
      <button
        className="btn-danger"
        disabled={del.isPending}
        onClick={() => confirm(`Видалити «${file.title}»? Цю дію не можна скасувати з інтерфейсу.`) && del.mutate()}
      >
        Видалити
      </button>
    </section>
  );
}
