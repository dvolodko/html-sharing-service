import { describe, expect, it } from 'vitest';
import { AuditLog } from '../src/models/AuditLog.js';
import { H, loginAs, newAgent, upload } from './helpers.js';

type Item = { action: string; actorLabel: string; fileTitle: string; createdAt: string };

async function setup() {
  const admin = await loginAs('root', 'admin');
  const anna = await loginAs('anna');
  const boris = await loginAs('boris');
  const a1 = await upload(anna, 'a', 'План Анни');
  await upload(boris, 'b', 'План Бориса');
  await anna.post(`/api/files/${a1}/keys`).set(H).send({ label: 'Олег' });
  await newAgent().post('/api/auth/login').set(H).send({ username: 'anna', password: 'wrong' });
  const filters = (await admin.get('/api/admin/audit/filters')).body;
  return { admin, filters };
}

const get = async (agent: ReturnType<typeof newAgent>, qs: string) => {
  const res = await agent.get(`/api/admin/audit?${qs}`);
  expect(res.status).toBe(200);
  return res.body.items as Item[];
};

describe('audit filters', () => {
  it('offers groups, people and documents from the log', async () => {
    const { filters } = await setup();
    expect(filters.groups.map((g: { key: string }) => g.key)).toContain('failed');
    expect(filters.users.map((u: { username: string }) => u.username)).toEqual(expect.arrayContaining(['anna', 'boris', 'root']));
    expect(filters.files.map((f: { title: string }) => f.title).sort()).toEqual(['План Анни', 'План Бориса']);
  });

  it('filters by group, person, document and period, and combines them', async () => {
    const { admin, filters } = await setup();
    const anna = filters.users.find((u: { username: string }) => u.username === 'anna').id;
    const annaDoc = filters.files.find((f: { title: string }) => f.title === 'План Анни').id;

    expect((await get(admin, 'group=failed')).map((i) => i.action)).toEqual(['login_failed']);
    const byAnna = await get(admin, `user=${anna}`);
    expect(byAnna.length).toBeGreaterThan(0);
    expect(byAnna.every((i) => i.actorLabel.includes('@anna'))).toBe(true);
    expect(byAnna.map((i) => i.action)).toContain('login_failed');
    expect((await get(admin, `file=${annaDoc}`)).every((i) => i.fileTitle === 'План Анни')).toBe(true);
    expect((await get(admin, `file=${annaDoc}&group=viewers`)).map((i) => i.action)).toEqual(['key_create']);

    const future = new Date(Date.now() + 3600_000).toISOString();
    expect(await get(admin, `from=${future}`)).toEqual([]);
    expect((await get(admin, `to=${future}`)).length).toBeGreaterThan(0);
  });

  it('pages with before inside a period', async () => {
    const { admin } = await setup();
    const t0 = Date.now() - 10 * 86400_000;
    await AuditLog.insertMany(
      Array.from({ length: 5 }, (_, i) => ({ action: 'login', actorType: 'user', createdAt: new Date(t0 + i * 1000) })),
    );
    const first = await get(admin, `group=logins&to=${new Date(t0 + 60_000).toISOString()}&limit=2`);
    expect(first).toHaveLength(2);
    const next = await get(admin, `group=logins&to=${new Date(t0 + 60_000).toISOString()}&limit=10&before=${first[1].createdAt}`);
    expect(next).toHaveLength(3);
  });

  it('rejects bad filter values and non-admins', async () => {
    const { admin } = await setup();
    expect((await admin.get('/api/admin/audit?user=nope')).status).toBe(400);
    expect((await admin.get('/api/admin/audit?from=not-a-date')).status).toBe(400);
    expect((await admin.get('/api/admin/audit?group=unknown')).status).toBe(400);
    const mod = await loginAs('mod');
    expect((await mod.get('/api/admin/audit/filters')).status).toBe(403);
  });
});
