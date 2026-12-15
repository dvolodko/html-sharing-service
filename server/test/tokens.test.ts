import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { H, html, loginAs, upload } from './helpers.js';

async function setup() {
  const owner = await loginAs('anna');
  const created = await owner.post('/api/tokens').set(H).send({ name: 'Claude Code' });
  expect(created.status).toBe(201);
  const secret = created.body.secret as string;
  expect(secret).toMatch(/^hs_/);
  const app = createApp();
  const bearer = (path: string, method: 'get' | 'post' | 'delete' | 'patch' = 'get') =>
    request(app)[method](path).set('Authorization', `Bearer ${secret}`);
  return { owner, secret, bearer, tokenId: created.body.token.id as string };
}

describe('API tokens', () => {
  it('reads documents and publishes versions without cookies or CSRF header', async () => {
    const { owner, bearer } = await setup();
    const slug = await upload(owner, 'first');

    expect((await bearer('/api/auth/me')).body.user.username).toBe('anna');
    const list = await bearer('/api/files');
    expect(list.body.files.map((f: { slug: string }) => f.slug)).toContain(slug);

    const raw = await bearer(`/api/files/${slug}/html`);
    expect(raw.status).toBe(200);
    expect(raw.headers['x-document-version']).toBe('1');
    expect(raw.text).toContain('first');

    const up = await bearer(`/api/files/${slug}/versions`, 'post').attach('file', html('second'), 'schema.html');
    expect(up.status).toBe(201);
    expect((await bearer(`/api/files/${slug}/html`)).text).toContain('second');
    expect((await bearer(`/api/files/${slug}/html?version=1`)).text).toContain('first');

    const log = await (await loginAs('root', 'admin')).get('/api/admin/audit');
    const entry = log.body.items.find((i: { action: string }) => i.action === 'version_upload');
    expect(entry.actorLabel).toContain('токен «Claude Code»');
  });

  it('cannot manage passwords, delete, administer or mint tokens', async () => {
    const { owner, bearer } = await setup();
    const slug = await upload(owner);
    expect((await bearer(`/api/files/${slug}/keys`)).status).toBe(403);
    expect((await bearer(`/api/files/${slug}/keys`, 'post').send({ label: 'x' })).status).toBe(403);
    expect((await bearer(`/api/files/${slug}`, 'delete')).status).toBe(403);
    expect((await bearer(`/api/files/${slug}`, 'patch').send({ title: 'x' })).status).toBe(403);
    expect((await bearer('/api/tokens')).status).toBe(403);
    expect((await bearer('/api/tokens', 'post').send({ name: 'x' })).status).toBe(403);
    expect((await bearer('/api/auth/change-password', 'post').send({})).status).toBe(403);
  });

  it('respects document ownership', async () => {
    const { bearer } = await setup();
    const other = await loginAs('boris');
    const slug = await upload(other);
    expect((await bearer(`/api/files/${slug}/html`)).status).toBe(200);
    expect((await bearer(`/api/files/${slug}/versions`, 'post').attach('file', html('x'), 'a.html')).status).toBe(403);
  });

  it('stops working when revoked, when the user is disabled, and after an admin password reset', async () => {
    const { owner, bearer, tokenId } = await setup();
    expect((await bearer('/api/files')).status).toBe(200);
    await owner.post(`/api/tokens/${tokenId}/revoke`).set(H);
    expect((await bearer('/api/files')).status).toBe(401);

    const fresh = await owner.post('/api/tokens').set(H).send({ name: 'second' });
    const app = createApp();
    const second = (path: string) => request(app).get(path).set('Authorization', `Bearer ${fresh.body.secret}`);
    expect((await second('/api/files')).status).toBe(200);
    const admin = await loginAs('root', 'admin');
    const users = await admin.get('/api/admin/users');
    const anna = users.body.users.find((u: { username: string }) => u.username === 'anna');
    await admin.post(`/api/admin/users/${anna.id}/reset-password`).set(H).send({ password: 'new-password-1' });
    expect((await second('/api/files')).status).toBe(401);
  });

  it('replaces a token: same name, new secret, old one revoked at once', async () => {
    const { owner, bearer, tokenId } = await setup();
    const extra = await owner.post('/api/tokens').set(H).send({ name: 'Ноутбук' });

    const rotated = await owner.post(`/api/tokens/${tokenId}/rotate`).set(H);
    expect(rotated.status).toBe(201);
    expect(rotated.body.token.name).toBe('Claude Code');
    expect((await bearer('/api/files')).status).toBe(401);
    const fresh = await request(createApp()).get('/api/files').set('Authorization', `Bearer ${rotated.body.secret}`);
    expect(fresh.status).toBe(200);
    // Other tokens are untouched.
    const other = await request(createApp()).get('/api/files').set('Authorization', `Bearer ${extra.body.secret}`);
    expect(other.status).toBe(200);
    // A revoked token cannot be rotated again.
    expect((await owner.post(`/api/tokens/${tokenId}/rotate`).set(H)).status).toBe(404);
  });

  it('rejects unknown tokens instead of falling back to the session cookie', async () => {
    const owner = await loginAs('anna');
    expect((await owner.get('/api/files').set('Authorization', 'Bearer hs_nope')).status).toBe(401);
  });

  it('lists tokens without their secret', async () => {
    const { owner, secret } = await setup();
    const list = await owner.get('/api/tokens');
    expect(list.body.tokens).toHaveLength(1);
    expect(JSON.stringify(list.body)).not.toContain(secret);
    expect(list.body.tokens[0].prefix).toBe(secret.slice(0, 9));
  });
});
