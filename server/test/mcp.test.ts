import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { createApp } from '../src/app.js';
import { H, loginAs, upload } from './helpers.js';

let server: Server;
let base: string;

beforeAll(async () => {
  server = createApp().listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => new Promise<void>((r) => server.close(() => r())));

async function connect(secret: string) {
  const client = new Client({ name: 'test', version: '1.0.0' });
  await client.connect(
    new StreamableHTTPClientTransport(new URL(`${base}/mcp`), { requestInit: { headers: { Authorization: `Bearer ${secret}` } } }),
  );
  return client;
}

async function tokenFor(username: string) {
  const agent = await loginAs(username);
  const res = await agent.post('/api/tokens').set(H).send({ name: 'Claude Code' });
  return { agent, secret: res.body.secret as string };
}

type Text = { type: 'text'; text: string };
const texts = (r: unknown) => ((r as { content: Text[] }).content).map((c) => c.text);

describe('MCP server', () => {
  it('rejects requests without a valid token', async () => {
    const res = await fetch(`${base}/mcp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
    });
    expect(res.status).toBe(401);
    await expect(connect('hs_invalid')).rejects.toThrow();
  });

  it('lists tools and runs read → edit → publish, keeping the link', async () => {
    const { agent, secret } = await tokenFor('anna');
    const slug = await upload(agent, '<h1>Етап 1</h1><p>Погодження</p>');
    const client = await connect(secret);

    expect(client.getInstructions()).toContain('http://app.test/v/<slug>');
    expect(client.getInstructions()).toContain('before looking for files on disk');
    const tools = (await client.listTools()).tools.map((t) => t.name).sort();
    expect(tools).toEqual(['create_document', 'edit_document', 'get_document', 'list_documents', 'update_document']);

    const list = JSON.parse(texts(await client.callTool({ name: 'list_documents', arguments: { mine: true } }))[0]);
    expect(list[0]).toMatchObject({ slug, version: 1, canEdit: true, link: `http://app.test/v/${slug}` });

    const [meta, body] = texts(await client.callTool({ name: 'get_document', arguments: { slug } }));
    expect(JSON.parse(meta)).toMatchObject({ version: 1, readVersion: 1 });
    expect(body).toContain('<h1>Етап 1</h1>');

    const edited = await client.callTool({
      name: 'edit_document',
      arguments: { slug, base_version: 1, edits: [{ old_text: '<p>Погодження</p>', new_text: '<p>Погодження</p><p>Підписання</p>' }], note: 'Додано етап' },
    });
    expect(edited.isError).toBeFalsy();
    expect(JSON.parse(texts(edited)[0])).toMatchObject({ published: true, version: 2, link: `http://app.test/v/${slug}` });

    const [, after] = texts(await client.callTool({ name: 'get_document', arguments: { slug } }));
    expect(after).toContain('<p>Підписання</p>');
    const versions = await agent.get(`/api/files/${slug}/versions`);
    expect(versions.body.versions[0]).toMatchObject({ number: 2, note: 'Додано етап' });
    await client.close();
  });

  it('refuses stale, ambiguous and unknown edits without publishing', async () => {
    const { agent, secret } = await tokenFor('anna');
    const slug = await upload(agent, '<p>a</p><p>a</p><p>b</p>');
    const client = await connect(secret);

    const stale = await client.callTool({ name: 'update_document', arguments: { slug, base_version: 7, html: '<p>x</p>' } });
    expect(stale.isError).toBe(true);
    expect(texts(stale)[0]).toContain('поточна версія 1');

    const ambiguous = await client.callTool({ name: 'edit_document', arguments: { slug, base_version: 1, edits: [{ old_text: '<p>a</p>', new_text: 'z' }] } });
    expect(ambiguous.isError).toBe(true);
    expect(texts(ambiguous)[0]).toContain('кілька разів');

    const missing = await client.callTool({
      name: 'edit_document',
      arguments: { slug, base_version: 1, edits: [{ old_text: '<p>b</p>', new_text: 'ok' }, { old_text: 'nope', new_text: '' }] },
    });
    expect(missing.isError).toBe(true);

    expect((await agent.get(`/api/files/${slug}`)).body.file.versionCount).toBe(1);
    await client.close();
  });

  it('lets others read but not change a document, and creates new ones', async () => {
    const { agent } = await tokenFor('anna');
    const slug = await upload(agent, 'anna doc');
    const { secret } = await tokenFor('boris');
    const client = await connect(secret);

    const read = await client.callTool({ name: 'get_document', arguments: { slug } });
    expect(JSON.parse(texts(read)[0])).toMatchObject({ canEdit: false });
    const denied = await client.callTool({ name: 'update_document', arguments: { slug, base_version: 1, html: '<p>hijack</p>' } });
    expect(denied.isError).toBe(true);

    const created = await client.callTool({ name: 'create_document', arguments: { html: '<html><head><title>План Бориса</title></head><body>x</body></html>' } });
    const out = JSON.parse(texts(created)[0]);
    expect(out).toMatchObject({ created: true, title: 'План Бориса', version: 1 });
    expect(out.link).toBe(`http://app.test/v/${out.slug}`);
    await client.close();
  });
});
