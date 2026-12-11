import type { Request, Response, NextFunction } from 'express';
import { ZodError } from 'zod';
import multer from 'multer';
import { HttpError } from '../services/errors.js';
import { config } from '../config.js';

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction) {
  if (err instanceof HttpError) {
    return res.status(err.status).json({ error: err.message, code: err.code });
  }
  if (err instanceof ZodError) {
    const first = err.issues[0];
    return res.status(400).json({
      error: first ? `${first.path.join('.') || 'дані'}: ${first.message}` : 'Некоректні дані',
      code: 'validation',
    });
  }
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      const mb = (config().maxUploadBytes / 1024 / 1024).toFixed(0);
      return res.status(413).json({ error: `Файл завеликий (максимум ${mb} МБ)`, code: 'too_large' });
    }
    return res.status(400).json({ error: err.message, code: 'upload' });
  }
  if ((err as { type?: string })?.type === 'entity.too.large') {
    return res.status(413).json({ error: 'Запит завеликий', code: 'too_large' });
  }
  console.error(err);
  res.status(500).json({ error: 'Внутрішня помилка сервера', code: 'internal' });
}
