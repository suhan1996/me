import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

// Opt in only after applying postgres.sql on the dedicated claims database.
test('Neon enforces concurrent claims, ownership and durable counters', {
  skip: process.env.RUN_NEON_TESTS !== '1',
}, async t => {
  const url = process.env.DATABASE_URL;
  assert.ok(url, 'DATABASE_URL is required for RUN_NEON_TESTS=1');
  const { neon } = await import('@neondatabase/serverless');
  const { bucketId, createDatabase } = await import('../src/neon-db.mjs');
  const sql = neon(url);
  const { DB, LIMITER, allowSend } = createDatabase(url);
  const id = 'test-' + randomUUID();
  const names = [id, id + '-b', id + '-c', id + '-d'];
  const owners = names.map(name => name + '@nyu.edu');
  const target = 'https://example.org/' + id;
  const buckets = [bucketId(url, 'ip', id), bucketId(url, 'email', owners[0])];

  t.after(async () => {
    await sql.transaction([
      sql.query(`DELETE FROM nyush_private.claims
        WHERE name = ANY($1::text[]) AND owner = ANY($2::text[]) AND target = $3`,
      [[...names, names[3].toUpperCase()], [...owners, owners[3].toUpperCase()], target]),
      sql.query('DELETE FROM nyush_private.rate_limits WHERE bucket = ANY($1::text[])', [buckets]),
    ]);
  });

  // Wait for every in-flight write before cleanup, including on assertion failures.
  async function race(operations) {
    const results = await Promise.allSettled(operations);
    const failure = results.find(result => result.status === 'rejected');
    if (failure) throw failure.reason;
    return results.map(result => result.value);
  }
  const insert = (name, email) => DB.prepare(
    'INSERT INTO claims (name, owner, target) VALUES (?, ?, ?) ON CONFLICT DO NOTHING'
  ).bind(name, email, target).run();
  await assert.rejects(insert(names[3].toUpperCase(), owners[3]), { code: '23514' });
  await assert.rejects(insert(names[3], owners[3].toUpperCase()), { code: '23514' });
  for (const contenders of [
    [[names[0], owners[0]], [names[0], owners[1]]],
    [[names[1], owners[2]], [names[2], owners[2]]],
  ]) {
    const results = await race(contenders.map(pair => insert(...pair)));
    assert.deepEqual(results.map(result => result.meta.changes).sort(), [0, 1]);
  }
  const row = await DB.prepare('SELECT owner FROM claims WHERE name = ?').bind(id).first();
  assert.ok(owners.slice(0, 2).includes(row.owner));
  const update = owner => DB.prepare('UPDATE claims SET target = ? WHERE name = ? AND owner = ?')
    .bind(target, id, owner).run();
  assert.equal((await update(owners[2])).meta.changes, 0);
  assert.equal((await update(row.owner)).meta.changes, 1);

  const other = createDatabase(url);
  const sends = await race([allowSend(owners[0]), other.allowSend(owners[0].toUpperCase())]);
  assert.deepEqual(sends.sort(), [false, true]);
  const hits = await race(Array.from({ length: 13 }, (_, i) =>
    (i % 2 ? LIMITER : other.LIMITER).limit({ key: id })));
  assert.equal(hits.filter(result => result.success).length, 12);
});
