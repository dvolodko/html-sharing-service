import { describe, expect, it } from 'vitest';
import { H, contentPath, html, loginAs, newAgent, upload } from './helpers.js';

describe('files and versions', () => {
  it('uploads, lists with author filter, and takes the title from <title>', async () => {
    const a = await loginAs('anna');
    const b = await loginAs('bohdan');
    await upload(a, 'x', 'План А');
    await upload(b, 'y', 'План Б');
    const all = await a.get('/api/files');
    expect(all.body.files).toHaveLength(2);
    const authors = await a.get('/api/authors');
    expect(authors.body.authors).toHaveLength(2);
    const annaId = authors.body.authors.find((x: { username: string }) => x.username === 'anna').id;
    const filtered = await a.get(`/api/files?author=${annaId}`);
    expect(filtered.body.files.map((f: { title: string }) => f.title)).toEqual(['План А']);
    expect(filtered.body.files[0].canManage).toBe(true);
    const fromB = await b.get(`/api/files?author=${annaId}`);
    expect(fromB.body.files[0].canManage).toBe(false);
  });

  it('rejects non-HTML and oversized uploads', async () => {
    const a = await loginAs('anna');
    const bad = await a.post('/api/files').set(H).attach('file', Buffer.from('hi'), 'notes.txt');
    expect(bad.status).toBe(400);
    const big = await a.post('/api/files').set(H).attach('file', Buffer.alloc(1.5 * 1024 * 1024, 'a'), 'big.html');
    expect(big.status).toBe(413);
  });

  it('keeps the same slug when a new version is uploaded, and restore makes a new version', async () => {
    const a = await loginAs('anna');
    const slug = await upload(a, 'first');
    const v2 = await a.post(`/api/files/${slug}/versions`).set(H).attach('file', html('second'), 'schema.html');
    expect(v2.status).toBe(201);
    expect(v2.body.number).toBe(2);

    const same = await a.post(`/api/files/${slug}/versions`).set(H).attach('file', html('second'), 'schema.html');
    expect(same.status).toBe(409);

    const view = await a.get(`/api/v/${slug}/view-url`);
    expect((await a.get(contentPath(view.body.url))).text).toContain('second');

    const restore = await a.post(`/api/files/${slug}/versions/1/restore`).set(H);
    expect(restore.body.number).toBe(3);
    const view3 = await a.get(`/api/v/${slug}/view-url`);
    expect((await a.get(contentPath(view3.body.url))).text).toContain('first');

    const versions = await a.get(`/api/files/${slug}/versions`);
    expect(versions.body.versions.map((v: { number: number }) => v.number)).toEqual([3, 2, 1]);
    expect(versions.body.versions[0]).toMatchObject({ isCurrent: true, restoredFrom: 1 });
  });

  it('lets other moderators view but not modify', async () => {
    const a = await loginAs('anna');
    const b = await loginAs('bohdan');
    const slug = await upload(a);
    expect((await b.get(`/api/v/${slug}`)).status).toBe(200);
    expect((await b.post(`/api/files/${slug}/versions`).set(H).attach('file', html('hack'), 'x.html')).status).toBe(403);
    expect((await b.patch(`/api/files/${slug}`).set(H).send({ title: 'x' })).status).toBe(403);
    expect((await b.delete(`/api/files/${slug}`).set(H)).status).toBe(403);
    expect((await b.post(`/api/files/${slug}/keys`).set(H).send({ label: 'x' })).status).toBe(403);
    const admin = await loginAs('root', 'admin');
    expect((await admin.patch(`/api/files/${slug}`).set(H).send({ title: 'Нова назва' })).status).toBe(200);
  });

  it('soft-deletes files', async () => {
    const a = await loginAs('anna');
    const slug = await upload(a);
    expect((await a.delete(`/api/files/${slug}`).set(H)).status).toBe(200);
    expect((await a.get(`/api/files/${slug}`)).status).toBe(404);
    expect((await a.get('/api/files')).body.files).toHaveLength(0);
  });

  it('does not list files to anonymous users', async () => {
    expect((await newAgent().get('/api/files')).status).toBe(401);
  });
});
