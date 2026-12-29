import { readFile } from 'node:fs/promises';
import { handle } from '../src/app.mjs';
import { createDatabase } from '../src/neon-db.mjs';
import { neonAuth } from '../src/neon-auth.mjs';

const assets = new Map([
  ['/', ['index.html', 'text/html']],
  ['/app.js', ['app.js', 'text/javascript']],
  ['/style.css', ['style.css', 'text/css']],
  ['/sh.svg', ['sh.svg', 'image/svg+xml']],
]);
const ASSETS = {
  async fetch(request) {
    const [file, type] = assets.get(new URL(request.url).pathname);
    const body = request.method === 'HEAD' ? null : await readFile('public/' + file);
    return new Response(body, { headers: { 'Content-Type': type + '; charset=utf-8' } });
  },
};

export default {
  async fetch(request) {
    const url = new URL(request.url);
    if (!url.hostname.endsWith('.nyu.sh')) {
      return Response.redirect('https://claim.nyu.sh/', 302);
    }
    const env = { ...createDatabase(process.env.DATABASE_URL), ASSETS };
    return handle(request, env, neonAuth(process.env.NEON_AUTH_BASE_URL));
  },
};
