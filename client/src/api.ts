export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public code?: string,
  ) {
    super(message);
  }
}

type Options = { method?: string; body?: unknown; form?: FormData };

export async function api<T = unknown>(path: string, opts: Options = {}): Promise<T> {
  const headers: Record<string, string> = { 'X-Requested-With': 'fetch' };
  let body: BodyInit | undefined;
  if (opts.form) body = opts.form;
  else if (opts.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(opts.body);
  }
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method: opts.method ?? (body ? 'POST' : 'GET'),
      headers,
      body,
      credentials: 'same-origin',
    });
  } catch {
    throw new ApiError(0, 'Немає з’єднання з сервером');
  }
  const data = res.headers.get('content-type')?.includes('json') ? await res.json() : null;
  if (!res.ok) {
    const msg =
      data?.error ??
      (res.status === 413
        ? 'Файл завеликий'
        : res.status >= 500
          ? 'Сервер тимчасово недоступний. Якщо він «прокидається», зачекайте хвилину.'
          : `Помилка ${res.status}`);
    throw new ApiError(res.status, msg, data?.code);
  }
  return data as T;
}

// ---- types -------------------------------------------------------------------
export type Role = 'admin' | 'moderator';

export interface User {
  id: string;
  username: string;
  displayName: string;
  role: Role;
  isActive: boolean;
  lastLoginAt: string | null;
  createdAt: string;
}

export interface Author {
  id: string;
  displayName: string;
  username: string;
}

export interface FileListItem {
  slug: string;
  title: string;
  author: Author | null;
  versionCount: number;
  sizeBytes: number;
  createdAt: string;
  updatedAt: string;
  canManage: boolean;
}

export interface FileDetails extends FileListItem {
  currentVersion: { number: number; createdAt: string; uploadedBy: string | null } | null;
}

export interface ViewerMeta {
  slug: string;
  title: string;
  author: string | null;
  version: number;
  updatedAt: string;
  access: 'user' | 'viewer';
  keyLabel: string | null;
  canManage: boolean;
}

export interface Version {
  number: number;
  sizeBytes: number;
  originalFilename: string;
  note: string;
  restoredFrom: number | null;
  uploadedBy: Author | null;
  createdAt: string;
  isCurrent: boolean;
}

export interface AccessKey {
  id: string;
  label: string;
  revokedAt: string | null;
  lastUsedAt: string | null;
  useCount: number;
  /** False for keys created before passwords could be shown again. */
  canReveal: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ApiTokenInfo {
  id: string;
  name: string;
  prefix: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
}

export interface AuditItem {
  id: string;
  action: string;
  actorType: 'user' | 'viewer' | 'system';
  actorLabel: string;
  fileTitle: string;
  meta: Record<string, unknown>;
  ip: string;
  createdAt: string;
}

/** Network errors and 5xx are what a sleeping/starting server returns. */
export function isTransient(e: unknown) {
  return e instanceof ApiError && (e.status === 0 || e.status >= 500);
}

/**
 * React Query retry policy for the first request of a page: keep retrying
 * every 3 s while the server wakes up (~2.5 min max).
 */
export const wakeRetry = {
  retry: (count: number, e: Error) => isTransient(e) && count < 50,
  retryDelay: 3000,
};
