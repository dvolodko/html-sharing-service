import { describe, expect, it } from 'vitest';
import { H, loginAs, makeUser, newAgent } from './helpers.js';
import { User } from '../src/models/User.js';

describe('auth', () => {
  it('logs in with correct credentials and returns the user', async () => {
    await makeUser('olena');
    const agent = newAgent();
    const res = await agent.post('/api/auth/login').set(H).send({ username: 'Olena', password: 'password123' });
    expect(res.status).toBe(200);
    expect(res.body.user.username).toBe('olena');
    expect(res.headers['set-cookie'][0]).toMatch(/hs_session=.*HttpOnly/);
    const me = await agent.get('/api/auth/me');
    expect(me.status).toBe(200);
  });

  it('rejects wrong password and inactive users', async () => {
    const u = await makeUser('ivan');
    const agent = newAgent();
    expect((await agent.post('/api/auth/login').set(H).send({ username: 'ivan', password: 'nope' })).status).toBe(401);
    u.isActive = false;
    await u.save();
    expect((await agent.post('/api/auth/login').set(H).send({ username: 'ivan', password: 'password123' })).status).toBe(401);
  });

  it('requires the CSRF header on state-changing requests', async () => {
    await makeUser('petro');
    const res = await newAgent().post('/api/auth/login').send({ username: 'petro', password: 'password123' });
    expect(res.status).toBe(403);
  });

  it('rate-limits repeated failed logins', async () => {
    await makeUser('max');
    const agent = newAgent();
    let last = 0;
    for (let i = 0; i < 11; i++) {
      last = (await agent.post('/api/auth/login').set(H).send({ username: 'max', password: 'bad' })).status;
    }
    expect(last).toBe(429);
  });

  it('invalidates sessions after an admin password reset', async () => {
    const admin = await loginAs('root', 'admin');
    const mod = await loginAs('mod');
    const modUser = await User.findOne({ username: 'mod' });
    const reset = await admin
      .post(`/api/admin/users/${modUser!.id}/reset-password`)
      .set(H)
      .send({ password: 'newpassword1' });
    expect(reset.status).toBe(200);
    expect((await mod.get('/api/auth/me')).status).toBe(401);
  });

  it('only admins reach admin endpoints', async () => {
    const mod = await loginAs('mod2');
    expect((await mod.get('/api/admin/users')).status).toBe(403);
    expect((await newAgent().get('/api/admin/users')).status).toBe(401);
  });

  it("returns audit entries with meta always present (login has no meta)", async () => {
    const admin = await loginAs("root", "admin");
    await new Promise((r) => setTimeout(r, 50)); // audit writes are fire-and-forget
    const res = await admin.get("/api/admin/audit");
    expect(res.status).toBe(200);
    const login = res.body.items.find((i: { action: string }) => i.action === "login");
    expect(login).toBeTruthy();
    expect(login.meta).toEqual({});
  });
});
