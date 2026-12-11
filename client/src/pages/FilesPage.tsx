import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { api, type Author, type FileListItem } from '../api';
import { formatBytes, formatDate, shareLink, timeAgo } from '../format';
import { CopyButton } from '../components/CopyButton';
import { UploadModal } from '../components/UploadModal';
import { isHtmlFile } from '../components/Dropzone';
import { FullPageSpinner } from '../components/Guards';
import { PlusIcon } from '../components/PlusIcon';

export function FilesPage() {
  const [params, setParams] = useSearchParams();
  const author = params.get('author') ?? '';
  const [q, setQ] = useState(params.get('q') ?? '');
  const [debouncedQ, setDebouncedQ] = useState(q);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [droppedFile, setDroppedFile] = useState<File | null>(null);
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedQ(q.trim()), 250);
    return () => clearTimeout(t);
  }, [q]);

  const authors = useQuery({
    queryKey: ['authors'],
    queryFn: () => api<{ authors: (Author & { count: number })[] }>('/authors').then((r) => r.authors),
  });
  const files = useQuery({
    queryKey: ['files', author, debouncedQ],
    queryFn: () => {
      const sp = new URLSearchParams();
      if (author) sp.set('author', author);
      if (debouncedQ) sp.set('q', debouncedQ);
      return api<{ files: FileListItem[] }>(`/files?${sp}`).then((r) => r.files);
    },
    placeholderData: (prev) => prev,
  });

  function setAuthor(id: string) {
    const sp = new URLSearchParams(params);
    if (id) sp.set('author', id);
    else sp.delete('author');
    setParams(sp, { replace: true });
  }

  // Drop an HTML file anywhere on the page to upload it.
  useEffect(() => {
    const over = (e: DragEvent) => {
      if (e.dataTransfer?.types.includes('Files')) {
        e.preventDefault();
        setDragging(true);
      }
    };
    const leave = (e: DragEvent) => {
      if (!e.relatedTarget) setDragging(false);
    };
    const drop = (e: DragEvent) => {
      e.preventDefault();
      setDragging(false);
      const f = e.dataTransfer?.files[0];
      if (f && isHtmlFile(f) && !uploadOpen) {
        setDroppedFile(f);
        setUploadOpen(true);
      }
    };
    window.addEventListener('dragover', over);
    window.addEventListener('dragleave', leave);
    window.addEventListener('drop', drop);
    return () => {
      window.removeEventListener('dragover', over);
      window.removeEventListener('dragleave', leave);
      window.removeEventListener('drop', drop);
    };
  }, [uploadOpen]);

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center gap-3">
        <h1 className="mr-auto text-2xl font-semibold">Документи</h1>
        <input className="input order-last w-full sm:order-none sm:w-56" placeholder="Пошук за назвою…" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="input order-last w-full sm:order-none sm:w-52" value={author} onChange={(e) => setAuthor(e.target.value)}>
          <option value="">Усі автори</option>
          {authors.data?.map((a) => (
            <option key={a.id} value={a.id}>
              {a.displayName} ({a.count})
            </option>
          ))}
        </select>
        <button
          className="btn-primary"
          onClick={() => {
            setDroppedFile(null);
            setUploadOpen(true);
          }}
        >
          <PlusIcon /> Додати
        </button>
      </div>

      {files.isLoading ? (
        <FullPageSpinner />
      ) : files.error ? (
        <p className="text-red-600">{files.error.message}</p>
      ) : files.data?.length === 0 ? (
        <div className="card flex flex-col items-center gap-3 px-6 py-16 text-center">
          <div className="text-4xl">📄</div>
          <p className="font-medium">{author || debouncedQ ? 'Нічого не знайдено' : 'Поки що немає жодного документа'}</p>
          <p className="text-sm text-slate-500">Перетягніть HTML-файл у це вікно або натисніть «Додати».</p>
        </div>
      ) : (
        <div className="card divide-y divide-slate-100">
          {files.data?.map((f) => (
            <div key={f.slug} className="group flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 hover:bg-slate-50">
              <Link to={`/v/${f.slug}`} className="min-w-0 flex-1 basis-56">
                <div className="truncate font-medium text-slate-900 group-hover:text-indigo-700">{f.title}</div>
                <div className="text-xs text-slate-500">
                  {f.author?.displayName ?? '—'} · оновлено{' '}
                  <span title={formatDate(f.updatedAt)}>{timeAgo(f.updatedAt)}</span> · v{f.versionCount} ·{' '}
                  {formatBytes(f.sizeBytes)}
                </div>
              </Link>
              <div className="flex items-center gap-2">
                <CopyButton text={shareLink(f.slug)} label="Посилання" className="btn-ghost btn-sm" />
                {f.canManage && (
                  <Link to={`/f/${f.slug}/manage`} className="btn-secondary btn-sm">
                    Керувати
                  </Link>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {uploadOpen && <UploadModal initialFile={droppedFile} onClose={() => setUploadOpen(false)} />}
      {dragging && !uploadOpen && (
        <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-indigo-600/10 backdrop-blur-[1px]">
          <div className="rounded-2xl border-2 border-dashed border-indigo-500 bg-surface px-10 py-8 text-lg font-medium text-indigo-700 shadow-xl">
            Відпустіть, щоб додати документ
          </div>
        </div>
      )}
    </div>
  );
}
