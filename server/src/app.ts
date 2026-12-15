import express from 'express';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import mongoose from 'mongoose';
import { loadUser, requireCustomHeader, restrictApiToken } from './middleware/auth.js';
import { createTokenLimiter } from './middleware/rateLimit.js';
import { errorHandler } from './middleware/errors.js';
import { authRouter } from './routes/auth.js';
import { filesRouter } from './routes/files.js';
import { viewerRouter } from './routes/viewer.js';
import { adminRouter } from './routes/admin.js';
import { contentRouter } from './routes/content.js';
import { tokensRouter } from './routes/tokens.js';
import { mcpRouter } from './routes/mcp.js';

export function createApp() {
  const app = express();
  app.set('trust proxy', true);
  app.disable('x-powered-by');
  app.use(cookieParser());

  // Uploaded HTML: own security headers, no API middleware.
  app.use('/content', contentRouter());
  // MCP for Claude: API-token auth, own body limit. Served by Render directly.
  app.use('/mcp', mcpRouter());

  const api = express.Router();
  api.use(helmet());
  api.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  api.use(express.json({ limit: '100kb' }));
  const tokenLimiter = createTokenLimiter();
  api.use((req, res, next) => (req.get('Authorization') ? tokenLimiter(req, res, next) : next()));
  api.use(loadUser);
  api.use(restrictApiToken);
  api.use(requireCustomHeader);

  api.get('/health', (_req, res) => {
    res.json({ ok: true, db: mongoose.connection.readyState === 1 });
  });
  api.use('/auth', authRouter());
  api.use('/admin', adminRouter());
  api.use('/tokens', tokensRouter());
  api.use(viewerRouter());
  api.use(filesRouter());
  api.use((_req, res) => {
    res.status(404).json({ error: 'Не знайдено', code: 'not_found' });
  });

  app.use('/api', api);
  app.get('/', (_req, res) => {
    res.type('text').send('HTML Share API');
  });
  app.use(errorHandler);
  return app;
}
