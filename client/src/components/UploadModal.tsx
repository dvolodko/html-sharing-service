import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '../api';
import { Modal } from './Modal';
import { Dropzone, readHtmlTitle } from './Dropzone';
import { useToast } from './Toast';

export function UploadModal({ initialFile, onClose }: { initialFile?: File | null; onClose: () => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const navigate = useNavigate();
  const qc = useQueryClient();
  const toast = useToast();

  async function pick(f: File) {
    setFile(f);
    const t = await readHtmlTitle(f);
    setTitle(t || f.name.replace(/\.(html?|xhtml)$/i, '').replace(/[_-]+/g, ' '));
  }

  // Prefill from a file dropped onto the page.
  const [used, setUsed] = useState(false);
  if (initialFile && !used) {
    setUsed(true);
    void pick(initialFile);
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!file) return;
    setBusy(true);
    setError('');
    const form = new FormData();
    form.append('file', file);
    form.append('title', title.trim());
    try {
      const res = await api<{ slug: string }>('/files', { form });
      await qc.invalidateQueries({ queryKey: ['files'] });
      await qc.invalidateQueries({ queryKey: ['authors'] });
      toast('Документ додано');
      navigate(`/f/${res.slug}/manage`);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <Modal title="Новий документ" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <Dropzone file={file} onFile={pick} />
        <div>
          <label className="label" htmlFor="title">
            Назва
          </label>
          <input id="title" className="input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Береться з <title> файлу" />
        </div>
        {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-secondary" onClick={onClose}>
            Скасувати
          </button>
          <button className="btn-primary" disabled={!file || !title.trim() || busy}>
            {busy ? 'Завантаження…' : 'Додати'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
