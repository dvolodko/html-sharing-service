import { useRef, useState } from 'react';

export const isHtmlFile = (f: File) => /\.(html?|xhtml)$/i.test(f.name);

export function Dropzone({
  file,
  onFile,
  hint = 'Перетягніть HTML-файл сюди або натисніть, щоб обрати',
}: {
  file: File | null;
  onFile: (f: File) => void;
  hint?: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [error, setError] = useState('');

  function accept(f: File | undefined) {
    if (!f) return;
    if (!isHtmlFile(f)) {
      setError('Потрібен файл .html або .htm');
      return;
    }
    setError('');
    onFile(f);
  }

  return (
    <div>
      <button
        type="button"
        onClick={() => input.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          accept(e.dataTransfer.files[0]);
        }}
        className={`flex w-full flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed px-4 py-8 text-center text-sm transition ${
          over ? 'border-indigo-500 bg-indigo-50' : 'border-slate-300 bg-slate-50 hover:border-slate-400'
        }`}
      >
        {file ? (
          <>
            <span className="font-medium text-slate-800">📄 {file.name}</span>
            <span className="text-xs text-slate-500">{(file.size / 1024).toFixed(0)} КБ · натисніть, щоб замінити</span>
          </>
        ) : (
          <span className="text-slate-500">{hint}</span>
        )}
      </button>
      <input
        ref={input}
        type="file"
        accept=".html,.htm,text/html"
        className="hidden"
        onChange={(e) => {
          accept(e.target.files?.[0]);
          e.target.value = '';
        }}
      />
      {error && <p className="mt-1 text-sm text-red-600">{error}</p>}
    </div>
  );
}

/** Reads <title> from an HTML file on the client to prefill the title field. */
export async function readHtmlTitle(f: File) {
  const text = await f.slice(0, 200_000).text();
  const m = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(text);
  const div = document.createElement('div');
  div.innerHTML = m?.[1] ?? '';
  return (div.textContent ?? '').replace(/\s+/g, ' ').trim();
}
