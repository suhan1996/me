import assert from 'node:assert/strict';
import test from 'node:test';
import { icons, renderPage } from '../public/littlelink/render.js';
import { handle } from '../src/app.mjs';
import { previewEnv } from './dev-env.mjs';

const origin = 'https://claim.nyu.sh';
const site = 'https://river.nyu.sh/';
const owner = { name: 'river', email: 'ab123@nyu.edu' };
const redirect = { ...owner, target: 'https://example.org/work' };
const link = { label: 'Portfolio', url: 'https://example.com/projects' };
// One gray pixel, encoded as a baseline JPEG.
const photo = 'data:image/jpeg;base64,' +
  '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAEBAQEBAQEBAQEBAQEBAQEBAQEBAQEB' +
  'AQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQH/wAALCAAB' +
  'AAEBAREA/8QAJgABAAAAAAAAAAAAAAAAAAAAABABAAAAAAAAAAAAAAAAAAAAAP/a' +
  'AAgBAQAAPwA//9k=';
const profile = { displayName: '李明', bio: 'Drawing by the river', links: [link], photo };
const page = { ...owner, profile };

function client() {
  const { env, auth } = previewEnv();
  const request = (path, options) => handle(new Request(new URL(path, origin), options), env, auth);
  const post = (path, data) => request(path, {
    method: 'POST', headers: { origin, 'Content-Type': 'application/json' }, body: JSON.stringify(data),
  });
  async function save(data) {
    const response = await post('/api/send', data);
    assert.equal(response.status, 200);
    const { action, demoCode } = await response.json();
    return post('/api/confirm', { ...data, action, code: demoCode });
  }
  const check = () => request('/api/check?name=river').then(r => r.json());
  return { request, post, save, check };
}

test('the editor and public pages serve only the bundled LittleLink assets', async () => {
  const { request } = client();
  const files = [
    ['littlelink.css', 'text/css'], ['page.css', 'text/css'],
    ['render.js', 'text/javascript'], ['LICENSE.txt', 'text/plain'],
    ...Array.from(icons, icon => ['icons/' + icon + '.svg', 'image/svg+xml']),
  ];
  for (const host of [origin, site]) {
    const base = new URL('/littlelink/', host);
    for (const [file, type] of files) {
      const response = await request(new URL(file, base));
      assert.equal(response.status, 200, file);
      assert.equal(response.headers.get('Content-Type').split(';')[0], type, file);
      assert.ok((await response.text()).trim(), file);
    }
    for (const file of ['icons/unlisted.svg', 'render.js.bak', '../src/app.mjs']) {
      assert.equal((await request(new URL(file, base))).status, 404, file);
    }
  }
});

test('a draft has the same links and icons without live navigation, and edit links stay in their environment', () => {
  const data = { ...profile, links: [link, { url: 'https://github.com/', label: 'Work' }] };
  const draft = renderPage('river', data, { draft: true });
  assert.match(draft, /icons\/github\.svg/);
  assert.match(draft, /Portfolio/);
  assert.doesNotMatch(draft, /<a [^>]*href=|<script/i);
  assert.ok(renderPage('river', data, { local: true }).includes('href="/?name=river"'));
  assert.ok(renderPage('river', data).includes('href="https://claim.nyu.sh/?name=river"'));
});

test('verification warns about a change between a page and a redirect', async () => {
  const { post, save } = client();
  const send = data => post('/api/send', data).then(r => r.json());
  assert.equal((await save(page)).status, 200);
  assert.equal((await send(page)).replaces, undefined);
  assert.equal((await send(redirect)).replaces, 'page');
  assert.equal((await save(redirect)).status, 200);
  assert.equal((await send(page)).replaces, 'redirect');
});

test('verified profiles render publicly without exposing their owner or running scripts', async () => {
  const { request, post, check } = client();
  assert.deepEqual(await check(), { name: owner.name, available: true });
  const pending = await post('/api/send', page);
  assert.equal(pending.status, 200);
  assert.equal((await request(site)).status, 404);
  const { demoCode, action } = await pending.json();
  const saved = await post('/api/confirm', { ...page, code: demoCode, action });
  assert.deepEqual(await saved.json(), { name: owner.name, profile });
  assert.deepEqual(await check(), { name: owner.name, available: false, profile });

  const response = await request(site);
  assert.equal(response.status, 200);
  assert.match(response.headers.get('Content-Type'), /^text\/html/i);
  const html = await response.text();
  for (const value of [profile.displayName, profile.bio, link.label, link.url, photo]) {
    assert.ok(html.includes(value), 'Missing public profile field');
  }
  assert.doesNotMatch(html, /ab123@nyu\.edu|<script\b/i);
  const head = await request(site, { method: 'HEAD' });
  assert.equal(head.status, 200);
  assert.equal(head.headers.get('Content-Type'), response.headers.get('Content-Type'));
  assert.equal(await head.text(), '');
  assert.equal((await request(site + 'private')).status, 404);
});

test('the owner can replace a profile, switch to a redirect, and switch back', async () => {
  const { request, save, check } = client();
  assert.equal((await save(page)).status, 200);
  const minimal = { ...owner, profile: { displayName: 'River' } };
  const edited = await save(minimal);
  assert.equal(edited.status, 200);
  const { profile: updated } = await edited.json();
  assert.equal(updated.displayName, 'River');
  assert.equal(updated.bio, '');
  const html = await (await request(site)).text();
  assert.match(html, /River/);
  assert.doesNotMatch(html, /Drawing by the river|data:image\/jpeg|example\.com\/projects/);

  assert.deepEqual(await (await save(redirect)).json(), { name: owner.name, target: redirect.target });
  assert.deepEqual(await check(), { name: owner.name, available: false });
  const result = await request(site);
  assert.equal(result.status, 302);
  assert.equal(result.headers.get('Location'), redirect.target);
  assert.equal((await save(page)).status, 200);
  const restored = await request(site);
  assert.equal(restored.status, 200);
  assert.equal(restored.headers.get('Location'), null);
  assert.match(await restored.text(), /Drawing by the river/);
});

test('pages and redirects share the same ownership and one-address limits', async () => {
  const { save, check } = client();
  assert.equal((await save(page)).status, 200);
  for (const content of [page, redirect]) {
    assert.equal((await save({ ...content, email: 'other@nyu.edu' })).status, 403);
    assert.equal((await save({ ...content, email: 'AB123@NYU.edu', name: 'lake' })).status, 409);
  }
  assert.deepEqual(await check(), { name: owner.name, available: false, profile });
});

test('invalid page data is rejected before sending a code or writing a page', async () => {
  const { post, check } = client();
  const minimal = { displayName: 'River' };
  const invalid = [
    {}, { displayName: ' ' }, { ...minimal, links: Array(6).fill(link) },
    ...['http://example.org/', 'javascript:void(0)', 'https://127.0.0.1/'].map(url =>
      ({ ...minimal, links: [{ ...link, url }] })),
    { ...minimal, photo: 'data:image/svg+xml;base64,PHN2Zy8+' },
    { ...minimal, photo: 'data:image/jpeg;base64,PHN2Zy8+' },
    { ...minimal, photo: 'https://example.com/image.jpg' },
  ];
  for (const fields of invalid) {
    const data = { ...owner, profile: fields };
    assert.equal((await post('/api/send', data)).status, 400, JSON.stringify(fields));
    assert.equal((await post('/api/confirm', { ...data, action: 'claim', code: '123456' })).status, 400);
  }
  assert.equal((await post('/api/send', { ...redirect, profile })).status, 400);
  assert.deepEqual(await check(), { name: owner.name, available: true });
});

test('profile fields and link labels are displayed as text', async () => {
  const { request, save } = client();
  const data = {
    displayName: 'River <em>Li</em>', bio: '<script>example()</script>',
    links: [{ ...link, label: '<b>Portfolio</b>' }],
  };
  assert.equal((await save({ ...owner, profile: data })).status, 200);
  const html = await (await request(site)).text();
  assert.doesNotMatch(html, /<script\b|<em>Li|<b>Portfolio/i);
  assert.match(html, /&lt;em&gt;Li/);
  assert.match(html, /&lt;script&gt;example/);
  assert.match(html, /&lt;b&gt;Portfolio/);
});
