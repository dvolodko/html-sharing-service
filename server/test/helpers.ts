import request from 'supertest';
import { createApp } from '../src/app.js';
import { User, type Role } from '../src/models/User.js';
import { hashPassword } from '../src/services/passwords.js';

export function newAgent() {
  return request.agent(createApp());
}

export async function makeUser(username: string, role: Role = 'moderator', password = 'password123') {
  return User.create({ username, displayName: username.toUpperCase(), role, passwordHash: await hashPassword(password) });
}

/** Logged-in agent that always sends the CSRF header. */
export async function loginAs(username: string, role: Role = 'moderator') {
  await makeUser(username, role);
  const agent = newAgent();
  const res = await agent
    .post('/api/auth/login')
    .set('X-Requested-With', 'fetch')
    .send({ username, password: 'password123' });
  if (res.status !== 200) throw new Error(`login failed: ${res.status}`);
  return agent;
}

export const H = { 'X-Requested-With': 'fetch' };

export function html(body: string, title = 'Doc') {
  return Buffer.from(`<!doctype html><html><head><title>${title}</title></head><body>${body}</body></html>`);
}

export async function upload(agent: ReturnType<typeof newAgent>, body = 'v1', title = 'Схема') {
  const res = await agent.post('/api/files').set(H).attach('file', html(body, title), 'schema.html');
  if (res.status !== 201) throw new Error(`upload failed: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body.slug as string;
}

/** Follows the signed iframe URL against the same app. */
export function contentPath(url: string) {
  return url.replace('http://content.test', '');
}
