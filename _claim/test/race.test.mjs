import assert from 'node:assert/strict';
import test from 'node:test';
import { handle } from '../src/app.mjs';
import { previewEnv } from './dev-env.mjs';

const portal = 'https://claim.nyu.sh';
const names = ['lisa', 'sam'];

function client() {
  // Both browsers use the same handler, database and simulated email provider.
  const { env, auth } = previewEnv();
  const request = (path, data) => handle(new Request(new URL(path, portal), data && {
    method: 'POST', headers: { origin: portal, 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  }), env, auth);
  async function send(data) {
    const response = await request('/api/send', data);
    assert.equal(response.status, 200);
    const { action, demoCode } = await response.json();
    return { ...data, action, code: demoCode };
  }
  const confirm = data => request('/api/confirm', data);
  const read = async name => (await request('/api/check?name=' + name)).json();
  return { send, confirm, read };
}

function draft(name, shade) {
  return {
    name, email: name + '@nyu.edu',
    profile: {
      displayName: name, bio: 'A page by ' + name, links: [], photo: '',
      background: 'function draw() { background(' + shade + '); }',
    },
  };
}

test('two owners editing at the same time keep independent profiles and sketches', async () => {
  const { send, confirm, read } = client();
  for (const shade of [120, 240]) {
    const edits = names.map((name, i) => draft(name, shade + i));
    const pending = await Promise.all(edits.map(send));
    const results = await Promise.all(pending.reverse().map(confirm));
    assert.deepEqual(results.map(r => r.status), [200, 200]);
    for (const { name, profile } of edits) {
      assert.deepEqual(await read(name), { name, available: false, profile });
    }
  }
});

test('two verified users choosing the same prefix cannot overwrite each other’s sketches', async () => {
  const { send, confirm, read } = client();
  const contenders = names.map((name, i) => ({ ...draft(name, 10 + i), name: 'river' }));
  const pending = await Promise.all(contenders.map(send));
  const results = await Promise.all(pending.map(confirm));
  assert.deepEqual(results.map(r => r.status).sort(), [200, 409]);
  const winner = results.findIndex(r => r.ok);
  const loser = contenders[1 - winner];
  const retry = await send(loser);
  assert.equal(retry.action, 'update');
  assert.equal((await confirm(retry)).status, 403);
  const ownerEdit = await send({ ...contenders[winner], profile: draft('river', 200).profile });
  const otherEdit = await send(loser);
  const attempts = await Promise.all([confirm(ownerEdit), confirm(otherEdit)]);
  assert.deepEqual(attempts.map(r => r.status), [200, 403]);
  assert.deepEqual((await read('river')).profile, ownerEdit.profile);
});
