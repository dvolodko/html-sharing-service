import { Router } from 'express';
import { Types } from 'mongoose';
import { z } from 'zod';
import { config } from '../config.js';
import { ApiToken, publicToken } from '../models/ApiToken.js';
import { requireUser } from '../middleware/auth.js';
import { generateApiToken } from '../services/apiTokens.js';
import { badRequest, notFound } from '../services/errors.js';
import { audit } from '../services/audit.js';

const MAX_ACTIVE = 20;

/** The signed-in user's own API tokens. Session only: a token cannot mint tokens. */
export function tokensRouter() {
  const r = Router();
  r.use(requireUser);

  r.get('/', async (req, res) => {
    const tokens = await ApiToken.find({ userId: req.user!._id }).sort({ revokedAt: 1, createdAt: -1 });
    // The MCP endpoint lives on the API host (Render), not behind the app proxy.
    res.json({ tokens: tokens.map(publicToken), mcpUrl: `${config().contentOrigin}/mcp` });
  });

  r.post('/', async (req, res) => {
    const { name } = z.object({ name: z.string().trim().min(1).max(100) }).parse(req.body);
    const active = await ApiToken.countDocuments({ userId: req.user!._id, revokedAt: null });
    if (active >= MAX_ACTIVE) throw badRequest(`Не більше ${MAX_ACTIVE} активних токенів`);
    const { token, tokenHash, prefix } = generateApiToken();
    const doc = await ApiToken.create({ userId: req.user!._id, name, tokenHash, prefix });
    audit(req, { action: 'token_create', meta: { label: name } });
    res.status(201).json({ token: publicToken(doc), secret: token });
  });

  r.post('/:id/revoke', async (req, res) => {
    if (!Types.ObjectId.isValid(req.params.id)) throw notFound('Токен не знайдено');
    const doc = await ApiToken.findOne({ _id: req.params.id, userId: req.user!._id });
    if (!doc) throw notFound('Токен не знайдено');
    if (!doc.revokedAt) {
      doc.revokedAt = new Date();
      await doc.save();
      audit(req, { action: 'token_revoke', meta: { label: doc.name } });
    }
    res.json({ token: publicToken(doc) });
  });

  /** Lost or leaked token: issue a new one under the same name and revoke this one at once. */
  r.post('/:id/rotate', async (req, res) => {
    if (!Types.ObjectId.isValid(req.params.id)) throw notFound('Токен не знайдено');
    const old = await ApiToken.findOneAndUpdate(
      { _id: req.params.id, userId: req.user!._id, revokedAt: null },
      { $set: { revokedAt: new Date() } },
      { returnDocument: 'after' },
    );
    if (!old) throw notFound('Активний токен не знайдено');
    const { token, tokenHash, prefix } = generateApiToken();
    const doc = await ApiToken.create({ userId: req.user!._id, name: old.name, tokenHash, prefix });
    audit(req, { action: 'token_rotate', meta: { label: old.name } });
    res.status(201).json({ token: publicToken(doc), secret: token });
  });

  r.delete('/:id', async (req, res) => {
    if (!Types.ObjectId.isValid(req.params.id)) throw notFound('Токен не знайдено');
    const doc = await ApiToken.findOne({ _id: req.params.id, userId: req.user!._id });
    if (!doc) throw notFound('Токен не знайдено');
    if (!doc.revokedAt) throw badRequest('Спочатку відкличте токен');
    await doc.deleteOne();
    res.json({ ok: true });
  });

  return r;
}
