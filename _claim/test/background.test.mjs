import assert from 'node:assert/strict';
import test from 'node:test';
import { handle } from '../src/app.mjs';
import { backgroundUrl, decodeSketch, renderPage } from '../public/littlelink/render.js';
import { previewEnv } from './dev-env.mjs';
import { exampleSketch } from '../public/littlelink/example.js';

const origin = 'https://claim.nyu.sh';
const site = 'https://lisa.nyu.sh/';
const owner = 'ab123@nyu.edu';
const profile = {
  displayName: 'Lisa', bio: 'Shanghai · New York',
  links: [{ label: 'Work', url: 'https://example.org/work' }],
  photo: 'data:image/jpeg;base64,' +
    '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAEBAQEBAQEBAQEBAQEBAQEBAQEBAQEB' +
    'AQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQH/wAALCAAB' +
    'AAEBAREA/8QAJgABAAAAAAAAAAAAAAAAAAAAABABAAAAAAAAAAAAAAAAAAAAAP/a' +
    'AAgBAQAAPwA//9k=',
};
const sketch = '// 流动\nfunction draw() { background(248); circle(frameCount % width, height / 2, 18); }\n';

function client() {
  const { env, auth } = previewEnv();
  const request = (path, options) => handle(new Request(new URL(path, origin), options), env, auth);
  const post = (path, data) => request('/api/' + path, {
    method: 'POST', headers: { origin, 'Content-Type': 'application/json' }, body: JSON.stringify(data),
  });
  const check = () => request('/api/check?name=lisa').then(r => r.json());
  async function pending(fields, email = owner) {
    const data = { name: 'lisa', email, profile: fields };
    const sent = await post('send', data);
    assert.equal(sent.status, 200);
    const { action, demoCode } = await sent.json();
    return { ...data, action, code: demoCode };
  }
  return { request, post, check, pending };
}

test('only the verified owner can add, replace or remove a background', async () => {
  const { request, post, check, pending } = client();
  const plain = { name: 'lisa', available: false, profile };
  const animated = { ...profile, background: sketch };
  assert.equal((await post('confirm', await pending(profile))).status, 200);
  const edit = await pending(animated);
  const wrong = edit.code === '000000' ? '111111' : '000000';
  assert.equal((await post('confirm', { ...edit, code: wrong })).status, 401);
  assert.deepEqual(await check(), plain);
  assert.doesNotMatch(await (await request(site)).text(), /<iframe/);
  assert.equal((await post('confirm', edit)).status, 200);
  assert.deepEqual(await check(), { ...plain, profile: animated });

  const replacement = { ...profile, background: 'function draw() { background(42); }' };
  for (const change of [replacement, { ...profile, background: '' }]) {
    const other = await pending(change, 'xy456@nyu.edu');
    assert.equal((await post('confirm', other)).status, 403);
    assert.deepEqual(await check(), { ...plain, profile: animated });
  }
  assert.equal((await post('confirm', await pending(replacement))).status, 200);
  assert.deepEqual(await check(), { ...plain, profile: replacement });
  assert.equal((await post('confirm', await pending({ ...profile, background: '' }))).status, 200);
  assert.deepEqual(await check(), plain);
  const restored = await request(site);
  assert.doesNotMatch(restored.headers.get('Content-Security-Policy'), /frame-src/);
  assert.doesNotMatch(await restored.text(), /<iframe/);
});

test('a new profile renders the same isolated sketch in the draft and on each visit', async () => {
  const { request, post, pending } = client();
  const animated = { ...profile, background: sketch };
  const claim = await pending(animated);
  assert.equal((await request(site)).status, 404);
  assert.equal((await post('confirm', claim)).status, 200);
  const draft = renderPage('lisa', animated, { draft: true });
  // The editor keeps the inert profile and the drawing in separate sibling frames.
  assert.match(draft, /class="themed draft"/);
  assert.doesNotMatch(draft, /<script|<iframe|function draw/);
  const editor = await (await request('/')).text();
  assert.match(editor, /id="artFrame"[^>]+sandbox="allow-scripts"/);
  assert.match(editor, /id="profileFrame"[^>]+sandbox="allow-same-origin"/);
  const page = await request(site);
  assert.match(page.headers.get('Content-Security-Policy'), /frame-src 'self'/);
  for (const html of [await page.text(), await (await request(site)).text()]) {
    const frame = html.match(/<iframe\b[^>]+>/)?.[0];
    assert.match(frame, /sandbox="allow-scripts"/);
    assert.ok(frame.includes('src="' + backgroundUrl(sketch) + '"'));
    const encoded = frame.match(/src="\/littlelink\/background\.html#([\w-]+)"/)?.[1];
    assert.equal(encoded, Buffer.from(sketch).toString('base64url'));
    assert.equal(decodeSketch(encoded), sketch);
    assert.doesNotMatch(html, /<script\b|function draw|ab123@nyu\.edu/i);
    assert.ok(html.includes(profile.photo));
    assert.ok(html.includes(profile.bio));
  }
});

test('a dark sketch can opt in to the same dark card in the editor and public profile', () => {
  for (const draft of [true, false]) {
    assert.match(renderPage('lisa', { ...profile, background: exampleSketch }, { draft }), /class="theme-dark"/);
    assert.match(renderPage('lisa', { ...profile, background: sketch }, { draft }), /class="theme-auto"/);
    assert.match(renderPage('lisa', profile, { draft }), /class="theme-auto"/);
  }
});

test('both hosts serve the sandboxed runner and the bundled drawing dependencies', async () => {
  const { request } = client();
  const assets = [
    ['background.css', 'text/css'], ['p5-LICENSE.txt', 'text/plain'], ['acorn-LICENSE.txt', 'text/plain'],
    ...['render.js', 'example.js', 'background.js', 'parser.js', 'sketch.js', 'p5.min.js'].map(file => [file, 'text/javascript']),
  ];
  for (const host of [origin, site]) {
    const base = new URL('/littlelink/', host);
    const runner = await request(new URL('background.html', base));
    assert.equal(runner.status, 200);
    assert.match(runner.headers.get('Content-Type'), /^text\/html/);
    const csp = runner.headers.get('Content-Security-Policy');
    assert.match(csp, /default-src 'none'/);
    assert.match(csp, /sandbox allow-scripts(?:;|$)/);
    assert.ok(csp.includes('frame-ancestors ' + base.origin + ';'));
    assert.match(csp, /form-action 'none'/);
    assert.doesNotMatch(csp, /unsafe-|allow-same-origin/);
    assert.match(runner.headers.get('Permissions-Policy'), /camera=\(\)/);
    assert.equal(runner.headers.get('Referrer-Policy'), 'no-referrer');
    assert.equal(runner.headers.get('X-Robots-Tag'), 'noindex');
    for (const [file, type] of assets) {
      const response = await request(new URL(file, base));
      assert.equal(response.status, 200, file);
      assert.equal(response.headers.get('Content-Type').split(';')[0], type, file);
      assert.equal(response.headers.get('X-Content-Type-Options'), 'nosniff');
      if (type === 'text/javascript') assert.equal(response.headers.get('Access-Control-Allow-Origin'), '*');
      assert.ok((await response.text()).trim(), file);
    }
  }
});

test('malformed backgrounds are rejected at both API steps', async () => {
  const { post, check } = client();
  for (const background of [null, false, 1, [], {}, 'function draw(', 'function draw() { alert(1); }',
    sketch + '// \ud800', sketch + '// ' + '界'.repeat(1400)]) {
    const data = { name: 'lisa', email: owner, profile: { ...profile, background } };
    assert.equal((await post('send', data)).status, 400);
    assert.equal((await post('confirm', { ...data, code: '123456', action: 'claim' })).status, 400);
  }
  assert.deepEqual(await check(), { name: 'lisa', available: true });
});
