import { randomInt } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';

const files = new Map([
  ['/', ['../public/index.html', 'text/html']],
  ['/style.css', ['../public/style.css', 'text/css']],
  ['/app.js', ['../public/app.js', 'text/javascript']],
  ['/sh.svg', ['../public/sh.svg', 'image/svg+xml']],
]);

const ASSETS = {
  async fetch(request) {
    const file = files.get(new URL(request.url).pathname);
    if (!file) return new Response(null, { status: 404 });
    const [path, type] = file;
    const body = request.method === 'HEAD' ? null : await readFile(new URL(path, import.meta.url));
    return new Response(body, { headers: { 'Content-Type': `${type}; charset=utf-8` } });
  },
};

export function previewEnv() {
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync(new URL('../schema.sql', import.meta.url), 'utf8'));
  const DB = {
    prepare(sql) {
      const statement = db.prepare(sql);
      function bind(...values) {
        // node:sqlite treats numbered D1 parameters (?1, ?2) as named bindings.
        const args = /\?\d/.test(sql)
          ? [Object.fromEntries(values.map((value, index) => [index + 1, value]))]
          : values;
        return {
          bind,
          async first() {
            const row = statement.get(...args);
            return row ? { ...row } : null;
          },
          async run() {
            const { changes } = statement.run(...args);
            return { meta: { changes } };
          },
        };
      }
      return bind();
    },
  };

  // Only the loopback preview and tests use this in-memory mailbox.
  const codes = new Map();
  const auth = {
    async send(email) {
      const code = randomInt(1_000_000).toString().padStart(6, '0');
      codes.set(email, { code, expires: Date.now() + 10 * 60_000, attempts: 5 });
      return code;
    },
    async verify(email, code) {
      const entry = codes.get(email);
      if (!entry) return null;
      const expired = Date.now() >= entry.expires;
      const valid = !expired && entry.code === code;
      if (valid || expired || --entry.attempts === 0) codes.delete(email);
      return valid ? email : null;
    },
  };

  const LIMITER = { async limit() { return { success: true }; } };
  return { env: { DB, ASSETS, LIMITER }, auth };
}
