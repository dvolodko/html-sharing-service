import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, type ApiTokenInfo } from '../api';
import { formatDate, timeAgo } from '../format';
import { CopyButton } from './CopyButton';
import { Modal } from './Modal';
import { PlusIcon } from './PlusIcon';
import { useToast } from './Toast';

const SERVER_NAME = 'html-share';

/**
 * Ready-to-paste command. --header is variadic, so it must come after the name
 * and URL. When replacing a token the old connector entry is removed first.
 */
function claudeCodeCommand(mcpUrl: string, secret: string, replace = false) {
  return `${replace ? `claude mcp remove ${SERVER_NAME} -s user; ` : ''}claude mcp add --transport http --scope user ${SERVER_NAME} ${mcpUrl} --header "Authorization: Bearer ${secret}"`;
}

export function ApiTokensSection() {
  const qc = useQueryClient();
  const toast = useToast();
  const [creating, setCreating] = useState(false);
  const [created, setCreated] = useState<{ name: string; secret: string; replaced?: boolean } | null>(null);
  const tokens = useQuery({
    queryKey: ['tokens'],
    queryFn: () => api<{ tokens: ApiTokenInfo[]; mcpUrl: string }>('/tokens'),
  });
  const action = useMutation({
    mutationFn: ({ t, op }: { t: ApiTokenInfo; op: 'revoke' | 'rotate' | 'delete' }) =>
      op === 'delete'
        ? api(`/tokens/${t.id}`, { method: 'DELETE' })
        : api<{ secret?: string }>(`/tokens/${t.id}/${op}`, { method: 'POST' }),
    onSuccess: (res, { t, op }) => {
      qc.invalidateQueries({ queryKey: ['tokens'] });
      if (op === 'revoke') toast(`Токен «${t.name}» відкликано`);
      if (op === 'rotate') setCreated({ name: t.name, secret: (res as { secret: string }).secret, replaced: true });
    },
    onError: (e) => toast(e.message, 'error'),
  });
  const mcpUrl = tokens.data?.mcpUrl ?? '';
  const list = tokens.data?.tokens ?? [];

  return (
    <section className="card space-y-4 p-6">
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1 basis-64">
          <h2 className="font-semibold">Claude та API-токени</h2>
          <p className="mt-1 text-sm text-slate-500">
            Токен дозволяє Claude читати документи, створювати нові й публікувати нові версії ваших документів від вашого імені. Паролями
            глядачів, видаленням і користувачами токен керувати не може.
          </p>
        </div>
        <button className="btn-primary btn-sm" onClick={() => setCreating(true)}>
          <PlusIcon size={14} /> Новий токен
        </button>
      </div>

      {tokens.isLoading ? (
        <p className="text-sm text-slate-500">Завантаження…</p>
      ) : list.length === 0 ? (
        <p className="rounded-lg bg-slate-50 px-4 py-3 text-sm text-slate-500">Токенів ще немає.</p>
      ) : (
        <div className="divide-y divide-slate-100 rounded-lg border border-slate-200">
          {list.map((t) => (
            <div key={t.id} className={`flex flex-wrap items-center gap-3 px-4 py-2.5 ${t.revokedAt ? 'bg-slate-50 text-slate-400' : ''}`}>
              <div className="min-w-0 flex-1 basis-56">
                <div className="font-medium">
                  {t.name}{' '}
                  {t.revokedAt ? (
                    <span className="badge bg-slate-200 text-slate-600">відкликано</span>
                  ) : (
                    <span className="badge bg-emerald-50 text-emerald-700">активний</span>
                  )}
                </div>
                <div className="text-xs text-slate-500">
                  <code>{t.prefix}…</code> · створено {formatDate(t.createdAt)} ·{' '}
                  {t.lastUsedAt ? `використано ${timeAgo(t.lastUsedAt)}` : 'ще не використовувався'}
                </div>
              </div>
              {t.revokedAt ? (
                <button className="btn-ghost btn-sm" title="Видалити зі списку" onClick={() => action.mutate({ t, op: 'delete' })}>
                  ✕
                </button>
              ) : (
                <>
                <button
                  className="btn-secondary btn-sm"
                  onClick={() =>
                    confirm(`Замінити токен «${t.name}» на новий? Старий одразу перестане працювати, і в Claude Code треба буде виконати нову команду.`) &&
                    action.mutate({ t, op: 'rotate' })
                  }
                >
                  Замінити
                </button>
                <button
                  className="btn-danger btn-sm"
                  onClick={() => confirm(`Відкликати токен «${t.name}»? Програми, що ним користуються, одразу втратять доступ.`) && action.mutate({ t, op: 'revoke' })}
                >
                  Відкликати
                </button>
                </>
              )}
            </div>
          ))}
        </div>
      )}

      <details className="rounded-lg border border-slate-200 px-4 py-3 text-sm">
        <summary className="cursor-pointer font-medium">Як підключити Claude</summary>
        <div className="mt-3 space-y-3 text-slate-600">
          <p>
            Працює в <b>Claude Code</b>: у терміналі, у VS Code і в розділі Code застосунку Claude (усі вони беруть конектор з одного місця, тож
            підключати достатньо один раз на комп’ютері).
          </p>
          <ol className="list-decimal space-y-1.5 pl-5">
            <li>Натисніть «Новий токен» і скопіюйте з вікна готову команду.</li>
            <li>
              Виконайте її в терміналі. Якщо термінал відповідає <code>claude: command not found</code>, Claude Code встановлено лише як
              розширення VS Code: замініть на початку <code>claude</code> на повний шлях{' '}
              <code className="break-all">&quot;$USERPROFILE/.vscode/extensions/anthropic.claude-code-&lt;версія&gt;-win32-x64/resources/native-binary/claude.exe&quot;</code>.
            </li>
            <li>Перезапустіть Claude Code (у VS Code: Ctrl+Shift+P → Developer: Reload Window).</li>
            <li>
              Просіть, наприклад: «Онови документ “План міграції”: додай етап погодження з юристами». Найнадійніше — дати посилання на документ.
            </li>
          </ol>
          <p>
            <b>Чат Claude (claude.ai і застосунок):</b> поки недоступно — власні конектори вимкнені в налаштуваннях нашої організації в Claude.
          </p>
          <p className="text-xs text-slate-500">
            Кожен співробітник підключає власний токен: так у журналі видно, хто що змінив. Якщо токен загубився або міг потрапити до сторонніх,
            натисніть «Замінити»: старий одразу перестане працювати, а ви отримаєте новий з готовою командою.
          </p>
        </div>
      </details>

      {creating && (
        <CreateTokenModal
          onClose={() => setCreating(false)}
          onCreated={(name, secret) => {
            setCreating(false);
            qc.invalidateQueries({ queryKey: ['tokens'] });
            setCreated({ name, secret });
          }}
        />
      )}
      {created && <TokenCreatedModal {...created} mcpUrl={mcpUrl} onClose={() => setCreated(null)} />}
    </section>
  );
}

function CreateTokenModal({ onClose, onCreated }: { onClose: () => void; onCreated: (name: string, secret: string) => void }) {
  const [name, setName] = useState('Claude Code');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const r = await api<{ token: ApiTokenInfo; secret: string }>('/tokens', { body: { name } });
      onCreated(r.token.name, r.secret);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }
  return (
    <Modal title="Новий API-токен" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <div>
          <label className="label" htmlFor="tn">
            Назва
          </label>
          <input id="tn" className="input" autoFocus value={name} onChange={(e) => setName(e.target.value)} />
          <p className="mt-1 text-xs text-slate-500">Де він використовуватиметься, напр. «Claude Code, ноутбук» чи «Claude.ai».</p>
        </div>
        {error && <p className="text-sm text-red-600">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-secondary" onClick={onClose}>
            Скасувати
          </button>
          <button className="btn-primary" disabled={!name.trim() || busy}>
            Створити
          </button>
        </div>
      </form>
    </Modal>
  );
}

function TokenCreatedModal({
  name,
  secret,
  mcpUrl,
  replaced,
  onClose,
}: {
  name: string;
  secret: string;
  mcpUrl: string;
  /** The token replaces an older one with the same name. */
  replaced?: boolean;
  onClose: () => void;
}) {
  const command = claudeCodeCommand(mcpUrl, secret, replaced);
  return (
    <Modal title={replaced ? `Новий токен «${name}»` : `Токен «${name}»`} onClose={onClose} wide>
      <div className="space-y-4">
        <div className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
          {replaced ? 'Старий токен уже не працює. ' : ''}Скопіюйте токен зараз: його показано лише один раз. Якщо загубите — натисніть
          «Замінити» біля нього.
        </div>
        <div>
          <div className="label">Токен</div>
          <div className="flex gap-2">
            <code className="input min-w-0 truncate font-mono">{secret}</code>
            <CopyButton text={secret} />
          </div>
        </div>
        <div>
          <div className="label">
            {replaced ? 'Оновити підключення в Claude Code (виконайте в терміналі)' : 'Підключити до Claude Code (виконайте в терміналі)'}
          </div>
          <pre className="input whitespace-pre-wrap break-all font-mono text-xs">{command}</pre>
          <CopyButton text={command} label="Скопіювати команду" className="btn-primary mt-2 w-full" />
        </div>
        <button className="btn-secondary w-full" onClick={onClose}>
          Готово
        </button>
      </div>
    </Modal>
  );
}
