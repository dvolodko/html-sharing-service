import { useEffect, useState } from 'react';

const SHOW_AFTER_MS = 1000;
const EXPECTED_SEC = 25;

/**
 * While `active`, returns whether the wait is long enough to assume the
 * server is asleep, and seconds left of the usual wake-up (15-20 s observed on Render free).
 */
export function useWakeCountdown(active: boolean) {
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!active) {
      setStartedAt(null);
      return;
    }
    setStartedAt(Date.now());
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, [active]);

  const elapsed = startedAt ? now - startedAt : 0;
  const waking = active && elapsed >= SHOW_AFTER_MS;
  const remaining = Math.max(0, EXPECTED_SEC - Math.floor((elapsed - SHOW_AFTER_MS) / 1000));
  return { waking, remaining };
}

function WakingMessage({ remaining, compact }: { remaining: number; compact?: boolean }) {
  const progress = ((EXPECTED_SEC - remaining) / EXPECTED_SEC) * 100;
  return (
    <div className={`flex flex-col items-center text-center ${compact ? 'gap-2' : 'gap-3'}`}>
      {!compact && <h1 className="text-lg font-semibold">Сервер прокидається</h1>}
      <p className="max-w-sm text-sm text-slate-500">
        {remaining > 0
          ? 'Зазвичай це не займає довше 25 секунд. Будь ласка, зачекайте…'
          : 'Це триває трохи довше, ніж зазвичай. Ще кілька секунд…'}
      </p>
      {remaining > 0 && (
        <div className={`font-semibold tabular-nums text-indigo-600 ${compact ? 'text-2xl' : 'text-4xl'}`}>{remaining}</div>
      )}
      <div className="h-1.5 w-56 overflow-hidden rounded-full bg-slate-200">
        <div
          className={`h-full rounded-full bg-indigo-600 transition-[width] duration-1000 ease-linear ${remaining === 0 ? 'animate-pulse' : ''}`}
          style={{ width: `${remaining === 0 ? 100 : progress}%` }}
        />
      </div>
    </div>
  );
}

/** Full-page loader for a page's first request: spinner, then the wake-up countdown. */
export function ServerLoading({ text }: { text: string }) {
  const { waking, remaining } = useWakeCountdown(true);
  return (
    <div className="flex h-full min-h-[50vh] items-center justify-center p-6">
      {waking ? (
        <WakingMessage remaining={remaining} />
      ) : (
        <div className="flex items-center text-sm text-slate-500">
          <span className="mr-2 inline-block h-4 w-4 animate-spin rounded-full border-2 border-slate-300 border-t-indigo-600" />
          {text}
        </div>
      )}
    </div>
  );
}

/** Inline variant, e.g. under a login button while the request is pending. */
export function InlineWaking({ active }: { active: boolean }) {
  const { waking, remaining } = useWakeCountdown(active);
  if (!waking) return null;
  return (
    <div className="mt-4 rounded-lg bg-slate-100 p-4">
      <p className="mb-2 text-center text-sm font-medium">Сервер прокидається</p>
      <WakingMessage remaining={remaining} compact />
    </div>
  );
}

/** Shown when the server still did not answer after all retries. */
export function ServerUnavailable({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="flex h-full min-h-[50vh] flex-col items-center justify-center gap-3 p-6 text-center">
      <h1 className="text-lg font-semibold">Не вдалося з’єднатися з сервером</h1>
      <p className="max-w-sm text-sm text-slate-500">{message}</p>
      <button className="btn-primary" onClick={onRetry}>
        Спробувати ще
      </button>
    </div>
  );
}
