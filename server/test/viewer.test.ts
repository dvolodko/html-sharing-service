import { describe, expect, it } from 'vitest';
import { H, contentPath, loginAs, newAgent, upload } from './helpers.js';
import { SANDBOX_FLAGS } from '../src/routes/content.js';

async function setup() {
  const owner = await loginAs('anna');
  const slug = await upload(owner, 'secret plan');
  const created = await owner.post(`/api/files/${slug}/keys`).set(H).send({ label: 'Для Олега' });
  expect(created.status).toBe(201);
  return { owner, slug, keyId: created.body.key.id as string, password: created.body.password as string };
}

describe('viewer access by named password', () => {
  it('requires a password, then grants access to that file only', async () => {
    const { owner, slug, password } = await setup();
    const other = await upload(owner, 'other');
    const viewer = newAgent();
    expect((await viewer.get(`/api/v/${slug}`)).status).toBe(401);
    expect((await viewer.post(`/api/v/${slug}/unlock`).set(H).send({ password: 'wrong' })).status).toBe(401);

    const ok = await viewer.post(`/api/v/${slug}/unlock`).set(H).send({ password: ` ${password.toUpperCase()} ` });
    expect(ok.status).toBe(200);
    expect(ok.body.file).toMatchObject({ access: 'viewer', keyLabel: 'Для Олега', canManage: false });

    const url = await viewer.get(`/api/v/${slug}/view-url`);
    expect(url.status).toBe(200);
    expect((await viewer.get(contentPath(url.body.url))).text).toContain('secret plan');

    expect((await viewer.get(`/api/v/${other}`)).status).toBe(401);
    expect((await viewer.get('/api/files')).status).toBe(401);
  });

  it('revoking a password cuts off open viewer sessions immediately', async () => {
    const { owner, slug, keyId, password } = await setup();
    const viewer = newAgent();
    await viewer.post(`/api/v/${slug}/unlock`).set(H).send({ password });
    expect((await viewer.get(`/api/v/${slug}`)).status).toBe(200);

    await owner.post(`/api/files/${slug}/keys/${keyId}/revoke`).set(H);
    expect((await viewer.get(`/api/v/${slug}`)).status).toBe(401);
    expect((await viewer.post(`/api/v/${slug}/unlock`).set(H).send({ password })).status).toBe(401);
  });

  it('regenerating a password invalidates the old one and keeps others working', async () => {
    const { owner, slug, keyId, password } = await setup();
    const second = await owner.post(`/api/files/${slug}/keys`).set(H).send({ label: 'Для підрядника' });
    const v1 = newAgent();
    const v2 = newAgent();
    await v1.post(`/api/v/${slug}/unlock`).set(H).send({ password });
    await v2.post(`/api/v/${slug}/unlock`).set(H).send({ password: second.body.password });

    const regen = await owner.post(`/api/files/${slug}/keys/${keyId}/regenerate`).set(H);
    expect(regen.body.password).not.toBe(password);
    expect((await v1.get(`/api/v/${slug}`)).status).toBe(401);
    expect((await v2.get(`/api/v/${slug}`)).status).toBe(200);
    expect((await newAgent().post(`/api/v/${slug}/unlock`).set(H).send({ password: regen.body.password })).status).toBe(200);
  });

  it('shows an existing password again to the owner only', async () => {
    const { owner, slug, keyId, password } = await setup();
    const list = await owner.get(`/api/files/${slug}/keys`);
    expect(list.body.keys[0]).toMatchObject({ canReveal: true });
    expect(JSON.stringify(list.body)).not.toContain(password);

    const shown = await owner.get(`/api/files/${slug}/keys/${keyId}/password`);
    expect(shown.status).toBe(200);
    expect(shown.body.password).toBe(password);
    expect(shown.headers['cache-control']).toBe('no-store');

    const stranger = await loginAs('boris');
    expect((await stranger.get(`/api/files/${slug}/keys/${keyId}/password`)).status).toBe(403);
    expect((await newAgent().get(`/api/files/${slug}/keys/${keyId}/password`)).status).toBe(401);

    const regen = await owner.post(`/api/files/${slug}/keys/${keyId}/regenerate`).set(H);
    expect((await owner.get(`/api/files/${slug}/keys/${keyId}/password`)).body.password).toBe(regen.body.password);

    await owner.post(`/api/files/${slug}/keys/${keyId}/revoke`).set(H);
    expect((await owner.get(`/api/files/${slug}/keys/${keyId}/password`)).status).toBe(400);
  });

  it('never exposes password hashes', async () => {
    const { owner, slug } = await setup();
    const keys = await owner.get(`/api/files/${slug}/keys`);
    expect(JSON.stringify(keys.body)).not.toMatch(/passwordHash|\$2[aby]\$/);
  });
});

describe('content endpoint', () => {
  it('serves HTML with sandbox CSP and rejects bad or foreign tokens', async () => {
    const { owner, slug } = await setup();
    const other = await upload(owner, 'other');
    const url = (await owner.get(`/api/v/${slug}/view-url`)).body.url as string;
    const res = await newAgent().get(contentPath(url));
    expect(res.status).toBe(200);
    expect(res.headers['content-security-policy']).toBe(`sandbox ${SANDBOX_FLAGS}; frame-ancestors http://app.test`);
    expect(res.headers['content-security-policy']).not.toContain('allow-same-origin');
    expect(res.headers['referrer-policy']).toBe('no-referrer');
    expect(res.headers['set-cookie']).toBeUndefined();

    const fileId = new URL(url).pathname.split('/').pop();
    expect((await newAgent().get(`/content/${fileId}`)).status).toBe(401);
    expect((await newAgent().get(`/content/${fileId}?t=garbage`)).status).toBe(401);

    const otherUrl = (await owner.get(`/api/v/${other}/view-url`)).body.url as string;
    const token = new URL(otherUrl).searchParams.get('t');
    expect((await newAgent().get(`/content/${fileId}?t=${token}`)).status).toBe(401);
  });
});
