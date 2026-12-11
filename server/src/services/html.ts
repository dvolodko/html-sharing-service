import { createHash } from 'node:crypto';
import { badRequest } from './errors.js';

const HTML_EXT = /\.(html?|xhtml)$/i;

export function decodeHtmlUpload(file: Express.Multer.File | undefined) {
  if (!file) throw badRequest('Файл не надіслано', 'no_file');
  if (!HTML_EXT.test(file.originalname)) {
    throw badRequest('Дозволені лише файли .html / .htm', 'bad_type');
  }
  let html = file.buffer.toString('utf8');
  if (html.charCodeAt(0) === 0xfeff) html = html.slice(1);
  if (!html.trim()) throw badRequest('Файл порожній', 'empty');
  if (html.includes('\u0000')) throw badRequest('Схоже, це не текстовий HTML-файл', 'binary');
  return {
    html,
    sizeBytes: Buffer.byteLength(html, 'utf8'),
    sha256: createHash('sha256').update(html).digest('hex'),
    originalFilename: decodeFilename(file.originalname),
  };
}

/** Busboy decodes multipart filenames as latin1; recover UTF-8 (Cyrillic names). */
function decodeFilename(name: string) {
  try {
    const decoded = Buffer.from(name, 'latin1').toString('utf8');
    return decoded.includes('\uFFFD') ? name : decoded;
  } catch {
    return name;
  }
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", nbsp: ' ' };

export function extractTitle(html: string): string | null {
  const m = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html);
  if (!m) return null;
  const t = m[1]
    .replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (_, e: string) => ENTITIES[e])
    .replace(/\s+/g, ' ')
    .trim();
  return t ? t.slice(0, 200) : null;
}

export function titleFromFilename(name: string) {
  return name.replace(HTML_EXT, '').replace(/[_-]+/g, ' ').trim() || 'Без назви';
}
