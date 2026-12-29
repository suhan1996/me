import assert from 'node:assert/strict';
import test from 'node:test';
import { handle } from '../src/app.mjs';
import { neonAuth } from '../src/neon-auth.mjs';
import { previewEnv } from './dev-env.mjs';

const origin = 'https://claim.nyu.sh';
const details = { name: 'river', email: 'ab123@nyu.edu', target: 'https://example.org/work' };
const claim = { ...details, action: 'claim' };
const site = 'https://river.nyu.sh/';

function client(provider) {
  const { env, auth } = previewEnv();
  function request(path, data) {
    const init = data && {
      method: 'POST', headers: { origin, 'Content-Type': 'application/json' }, body: JSON.stringify(data),
    };
    return handle(new Request(new URL(path, origin), init), env, provider ?? auth);
  }
  async function withCode(data) {
    const response = await request('/api/send', data);
    assert.equal(response.status, 200);
    const { demoCode, action = data.action } = await response.json();
    assert.match(demoCode, /^\d{6}$/);
    return { ...data, action, code: demoCode };
  }
  return { request, withCode, db: env.DB };
}

test('the same form claims a free name and updates it only for its verified owner', async () => {
  const { request, withCode } = client();
  const first = await withCode(details);
  assert.equal(first.action, 'claim');
  assert.equal((await request('/api/confirm', first)).status, 200);

  const edit = { ...details, target: 'https://example.org/new' };
  const other = await withCode({ ...edit, email: 'other@nyu.edu' });
  assert.equal(other.action, 'update');
  assert.equal((await request('/api/confirm', other)).status, 403);
  assert.equal((await request(site)).headers.get('Location'), details.target);

  const owner = await withCode({ ...edit, email: 'AB123@nyu.edu' });
  assert.equal(owner.action, 'update');
  assert.equal((await request('/api/confirm', owner)).status, 200);
  const second = await withCode({ ...details, name: 'mountain' });
  assert.equal(second.action, 'claim');
  assert.equal((await request('/api/confirm', second)).status, 409);
  assert.equal((await request(site)).headers.get('Location'), edit.target);
});

test('send reveals only the operation, never whether the supplied email owns a taken name', async () => {
  const { request } = client({ async send() {}, async verify(email) { return email; } });
  const send = email => request('/api/send', { ...details, email }).then(r => r.json());
  assert.deepEqual(await send(details.email), { sent: true, action: 'claim' });
  assert.equal((await request('/api/confirm', { ...claim, code: '123456' })).status, 200);
  for (const email of [details.email, 'someone@nyu.edu']) {
    assert.deepEqual(await send(email), { sent: true, action: 'update' });
  }
});

test('a pending update cannot create a name if the original claim disappears', async () => {
  const { request, withCode, db } = client();
  assert.equal((await request('/api/confirm', await withCode(details))).status, 200);
  const edit = await withCode(details);
  assert.equal(edit.action, 'update');
  await db.prepare('DELETE FROM claims WHERE name = ?').bind(details.name).run();
  assert.equal((await request('/api/confirm', edit)).status, 403);
  assert.equal((await request(site)).status, 404);
});

test('availability changes only after a valid code claims a name independent of the email', async () => {
  const { request, withCode } = client();
  const check = () => request('/api/check?name=River').then(res => res.json());
  assert.equal((await request('/api/check?name=admin')).status, 400);
  const data = await withCode(claim);
  const wrong = data.code === '000000' ? '111111' : '000000';
  assert.equal((await request('/api/confirm', { ...data, code: wrong })).status, 401);
  assert.deepEqual(await check(), { name: 'river', available: true });
  assert.equal((await request(site)).status, 404);
  assert.equal((await request('/api/confirm', data)).status, 200);
  assert.deepEqual(await check(), { name: 'river', available: false });
  assert.equal((await request('/api/confirm', data)).status, 401);
  const second = await withCode({ ...claim, email: 'AB123@nyu.edu', name: 'mountain' });
  assert.equal((await request('/api/confirm', second)).status, 409);
});

test('two verified claimants racing for one name get one winner and one conflict', async () => {
  const { request, withCode } = client();
  const other = { ...details, email: 'xy456@nyu.edu', target: 'https://example.com/' };
  const contenders = await Promise.all([details, other].map(withCode));
  assert.deepEqual(contenders.map(data => data.action), ['claim', 'claim']);
  const results = await Promise.all(contenders.map(data => request('/api/confirm', data)));
  assert.deepEqual(results.map(res => res.status).sort(), [200, 409]);
  const winner = contenders[results.findIndex(res => res.status === 200)];
  assert.equal((await request(site)).headers.get('Location'), winner.target);
});

test('different names racing for the same verified mailbox produce exactly one claim', async () => {
  // Both verifications succeed so the database must arbitrate independently of OTP reuse.
  const verified = [];
  const { request } = client({ async verify(email) { verified.push(email); return claim.email; } });
  const contenders = [
    { ...claim, code: '123456' },
    { ...claim, name: 'mountain', email: 'Ab123@NYU.edu', code: '654321' },
  ];
  const results = await Promise.all(contenders.map(data => request('/api/confirm', data)));
  assert.deepEqual(verified, [claim.email, claim.email]);
  assert.deepEqual(results.map(res => res.status).sort(), [200, 409]);
  for (const [i, data] of contenders.entries()) {
    const redirect = await request('https://' + data.name + '.nyu.sh/');
    assert.equal(redirect.status, results[i].ok ? 302 : 404);
  }
});

test('the schema independently enforces case-insensitive uniqueness for names and owners', async () => {
  const { env } = previewEnv();
  const insert = (name, owner) => env.DB.prepare('INSERT INTO claims (name, owner, target) VALUES (?, ?, ?)')
    .bind(name, owner, claim.target).run();
  await insert(claim.name, claim.email);
  await assert.rejects(insert('River', 'other@nyu.edu'), /UNIQUE constraint failed: claims\.name/);
  await assert.rejects(insert('mountain', 'Ab123@NYU.edu'), /UNIQUE constraint failed: claims\.owner/);
});

test('a provider verifying a different mailbox cannot authorize a claim or edit', async () => {
  let verified = 'other@nyu.edu';
  const { request } = client({ async verify() { return verified; } });
  const data = { ...claim, code: '123456' };
  assert.equal((await request('/api/confirm', data)).status, 401);
  verified = claim.email;
  assert.equal((await request('/api/confirm', data)).status, 200);
  verified = 'other@nyu.edu';
  const edit = { ...data, action: 'update', target: 'https://example.com/' };
  assert.equal((await request('/api/confirm', edit)).status, 401);
  assert.equal((await request(site)).headers.get('Location'), claim.target);
});

test('only the verified owner can edit and only the stored URL controls the redirect', async () => {
  const { request, withCode } = client();
  assert.equal((await request('/api/confirm', await withCode(claim))).status, 200);
  const edit = { ...claim, action: 'update', target: 'https://example.org/new?q=1#work' };
  const other = await withCode({ ...edit, email: 'xy456@nyu.edu' });
  assert.equal((await request('/api/confirm', other)).status, 403);
  assert.equal((await request(site)).headers.get('Location'), claim.target);
  assert.equal((await request('/api/confirm', await withCode(edit))).status, 200);
  const redirect = await request(site + '?target=https://example.net');
  assert.equal(redirect.status, 302);
  assert.equal(redirect.headers.get('Location'), edit.target);
  assert.equal((await request(site + 'other')).status, 404);
});

test('production auth checks verified identities and keeps credentials out of responses', async () => {
  const provider = neonAuth('https://auth.example.org/branch/auth/', async (url, init) => {
    assert.equal(init.headers.Origin, 'https://auth.example.org');
    assert.equal(init.method, 'POST');
    if (url.endsWith('/auth/email-otp/send-verification-otp')) {
      assert.deepEqual(JSON.parse(init.body), { email: claim.email, type: 'sign-in' });
      return Response.json({ success: true, demoCode: '123456' });
    }
    assert.equal(url, 'https://auth.example.org/branch/auth/sign-in/email-otp');
    assert.deepEqual(JSON.parse(init.body), { email: claim.email, otp: '123456' });
    return Response.json({
      user: { email: claim.email, emailVerified: true },
      token: 'private-access',
    }, { headers: { 'Set-Cookie': 'auth=private-refresh' } });
  });
  const { request } = client(provider);
  const send = await request('/api/send', details);
  const confirm = await request('/api/confirm', { ...claim, code: '123456' });
  assert.deepEqual(await send.json(), { sent: true, action: 'claim' });
  assert.deepEqual(await confirm.json(), { name: claim.name, target: claim.target });
  for (const response of [send, confirm]) {
    assert.doesNotMatch(JSON.stringify([...response.headers]), /private-|test-key|123456|set-cookie/i);
  }
});

test('production auth rejects missing verification or a mismatched email', async () => {
  for (const user of [
    { email: claim.email },
    { email: claim.email, emailVerified: false },
    { email: 'other@nyu.edu', emailVerified: true },
    null,
  ]) {
    const provider = neonAuth('https://auth.example.org/', async () => Response.json({ user }));
    const { request } = client(provider);
    const result = await request('/api/confirm', { ...claim, code: '123456' });
    assert.equal(result.status, 401);
    assert.equal((await request(site)).status, 404);
  }
});

test('the email cooldown applies to the same address across case and prefix changes', async () => {
  const { env } = previewEnv();
  const recipients = new Set();
  env.allowSend = async email => {
    if (recipients.has(email)) return false;
    recipients.add(email);
    return true;
  };
  const sent = [];
  const send = data => handle(new Request(origin + '/api/send', {
    method: 'POST', headers: { origin, 'Content-Type': 'application/json' }, body: JSON.stringify(data),
  }), env, { async send(email) { sent.push(email); } });
  assert.equal((await send(claim)).status, 200);
  assert.equal((await send({ ...claim, name: 'lake', email: ' AB123@NYU.edu ' })).status, 429);
  assert.deepEqual(sent, [claim.email]);
});

test('invalid or unavailable requests fail before sending email', async () => {
  let sent = 0;
  const { request } = client({ async send() { sent++; } });
  for (const changes of [{ email: 'fake@notnyu.edu' }, { name: 'login' }, { target: 'http://example.org' }]) {
    assert.equal((await request('/api/send', { ...claim, ...changes })).status, 400);
  }
  assert.equal((await request('/api/send', { ...claim, action: 'update' })).status, 409);
  assert.equal((await request('/api/confirm', { ...details, code: '123456' })).status, 400);
  assert.equal(sent, 0);
});

test('direct send and confirm requests reject aliases and malformed emails before auth', async () => {
  const { request } = client({});
  for (const email of ['ab123+extra@nyu.edu', 'ab123@nyu.edu.example', 'ab123@school.nyu.edu',
    'a..b@nyu.edu', 'ab123@@nyu.edu', 'a@nyu.edu\r\nBcc:b@nyu.edu', null, [claim.email]]) {
    for (const path of ['/api/send', '/api/confirm']) {
      assert.equal((await request(path, { ...claim, email, code: '123456' })).status, 400);
    }
  }
});

test('requests without Content-Length have the same 8 KiB limit', async () => {
  const { request } = client();
  assert.equal((await request('/api/send', { ...claim, padding: 'x'.repeat(8192) })).status, 413);
});

test('only the portal origin may request a code and rate limits are enforced', async () => {
  const { env } = previewEnv();
  let sent = 0;
  const provider = { async send() { sent++; } };
  const submit = source => handle(new Request(origin + '/api/send', {
    method: 'POST', headers: { Origin: source, 'Content-Type': 'application/json' }, body: JSON.stringify(claim),
  }), env, provider);
  assert.equal((await submit('https://river.nyu.sh')).status, 403);
  env.LIMITER.limit = async () => ({ success: false });
  assert.equal((await submit(origin)).status, 429);
  assert.equal(sent, 0);
});
