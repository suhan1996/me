import { createHmac } from 'node:crypto';
import { neon } from '@neondatabase/serverless';

// Only keyed digests cross the database boundary for rate limiting.
export function bucketId(connectionString, kind, value) {
  return createHmac('sha256', connectionString).update(`nyush:${kind}:${value}`).digest('hex');
}

export function createDatabase(connectionString) {
  const sql = neon(connectionString);
  const DB = {
    prepare(statement) {
      // The shared handler uses fixed statements with anonymous placeholders.
      let index = 0;
      const query = statement.replace(/\bclaims\b/g, 'nyush_private.claims')
        .replace(/\?/g, () => '$' + ++index);
      return {
        bind(...values) {
          return {
            async first() {
              const rows = await sql.query(query, values);
              return rows[0] ?? null;
            },
            async run() {
              const { rowCount } = await sql.query(query, values, { fullResults: true });
              return { meta: { changes: rowCount } };
            },
          };
        },
      };
    },
  };

  async function take(kind, value, max) {
    const bucket = bucketId(connectionString, kind, value);
    // One atomic upsert per key. Rejections never extend the 60-second window.
    const [accepted] = await sql.transaction([
      sql.query(`
        INSERT INTO nyush_private.rate_limits AS r (bucket, expires_at, hits)
        VALUES ($1, now() + interval '60 seconds', 1)
        ON CONFLICT (bucket) DO UPDATE SET
          expires_at = CASE WHEN r.expires_at <= now() THEN EXCLUDED.expires_at ELSE r.expires_at END,
          hits = CASE WHEN r.expires_at <= now() THEN 1 ELSE r.hits + 1 END
        WHERE r.expires_at <= now() OR r.hits < $2
        RETURNING 1`, [bucket, max]),
      // Prune expired digests without waiting on other active counters.
      sql.query(`
        DELETE FROM nyush_private.rate_limits WHERE bucket IN (
          SELECT bucket FROM nyush_private.rate_limits
          WHERE expires_at <= now() ORDER BY expires_at LIMIT 64 FOR UPDATE SKIP LOCKED
        )`),
    ]);
    return accepted.length === 1;
  }

  const LIMITER = { async limit({ key }) { return { success: await take('ip', key, 12) }; } };
  const allowSend = email => take('email', email.trim().toLowerCase(), 1);
  return { DB, LIMITER, allowSend };
}
