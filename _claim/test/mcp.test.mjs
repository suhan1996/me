import assert from 'node:assert/strict';
import test from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { handle } from '../src/app.mjs';

const endpoint = new URL('https://claim.nyu.sh/mcp');
const code = '// 紫色\nfunction draw() { background("#eee6ff"); }';

async function connect(t, local = false) {
  const client = new Client({ name: 'nyu-sh-test', version: '1.0.0' });
  const transport = new StreamableHTTPClientTransport(endpoint, {
    // Leave DB and email adapters out so accidental reads or sends fail the test.
    fetch: (url, init) => handle(new Request(url, init), { local }),
  });
  t.after(() => client.close());
  await client.connect(transport);
  assert.equal(transport.sessionId, undefined);
  return client;
}

const preview = (client, args) => client.callTool({ name: 'preview_background', arguments: args });

test('MCP exposes one read-only tool and returns an exact UTF-8 draft in a preview fragment', async t => {
  const client = await connect(t);
  const { tools } = await client.listTools();
  assert.deepEqual(tools.map(tool => tool.name), ['preview_background']);
  assert.equal(tools[0].annotations.readOnlyHint, true);
  assert.deepEqual(tools[0].inputSchema.required, ['code']);
  const result = await preview(client, { name: 'Lisa', code });
  const { previewUrl } = result.structuredContent;
  assert.ok(result.content[0].text.includes(previewUrl));
  const url = new URL(previewUrl);
  assert.match(url.hash, /^#p5=[A-Za-z0-9_-]+$/);
  assert.equal(Buffer.from(url.hash.slice(4), 'base64url').toString(), code);
  url.hash = '';
  assert.equal(url.href, 'https://claim.nyu.sh/?name=lisa');
  const sample = tools[0].description.split('Example: ')[1];
  const sampleResult = await preview(client, { code: sample });
  assert.match(sampleResult.structuredContent.previewUrl, /^https:\/\/claim\.nyu\.sh\/#p5=/);
});

test('simultaneous MCP clients receive only their own drafts without profile storage', async t => {
  const drafts = [
    { name: 'lisa', code },
    { name: 'sam', code: '// 海浪\nfunction draw() { background("#234566"); }' },
  ];
  const clients = await Promise.all(drafts.map(() => connect(t)));
  const results = await Promise.all(clients.map((client, i) => preview(client, drafts[i])));
  for (const [i, { name, code: source }] of drafts.entries()) {
    const expected = `https://claim.nyu.sh/?name=${name}#p5=${Buffer.from(source).toString('base64url')}`;
    assert.deepEqual(results[i].structuredContent, { previewUrl: expected });
    assert.ok(results[i].content[0].text.includes(expected));
    assert.ok(!results[1 - i].content[0].text.includes(expected));
  }
});

test('local MCP links stay on loopback', async t => {
  const client = await connect(t, true);
  const result = await preview(client, { code });
  assert.match(result.structuredContent.previewUrl, /^http:\/\/127\.0\.0\.1:8070\/#p5=/);
});

test('MCP rejects unsupported sketches, invalid prefixes and stray fields', async t => {
  const client = await connect(t);
  for (const args of [
    { code, name: 'admin' }, { code, name: 'lisa.nyu.sh' }, { code, email: 'x@nyu.edu' },
    { code: 'function draw(){ document.write("hello") }' }, { code: ' ' },
    { code: '// ' + '紫'.repeat(1400) + '\n' + code }, { code: '// \uD800\n' + code },
  ]) {
    const result = await preview(client, args);
    assert.ok(result.isError);
    assert.equal(result.structuredContent, undefined);
  }
});

test('MCP refuses unexpected origins, other methods and oversized JSON requests', async () => {
  const headers = { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' };
  const send = (body, extra = {}) => handle(new Request(endpoint, {
    method: 'POST', body, headers: { ...headers, ...extra },
  }), {});
  const get = await handle(new Request(endpoint), {});
  assert.equal(get.status, 405);
  assert.equal(get.headers.get('Allow'), 'POST');
  assert.equal((await send('{}', { Origin: 'https://lisa.nyu.sh' })).status, 403);
  assert.equal((await send('{}', { Origin: 'null' })).status, 403);
  assert.equal((await send('x'.repeat(32769))).status, 413);
  const subdomain = new Request('https://lisa.nyu.sh/mcp', { method: 'POST', headers, body: '{}' });
  assert.equal((await handle(subdomain, {})).status, 404);
  const result = await send('{"jsonrpc":"2.0","id":1,"method":"ping"}', { Origin: endpoint.origin });
  assert.equal(result.status, 200);
  assert.equal(result.headers.get('Cache-Control'), 'no-store');
  assert.deepEqual((await result.json()).result, {});
});
