import { readFile } from 'node:fs/promises';
import { icons } from '../public/littlelink/render.js';

// Explicit public files shared by Vercel and the local preview.
const files = new Map([
  ['/', ['index.html', 'text/html']],
  ['/app.js', ['app.js', 'text/javascript']],
  ['/style.css', ['style.css', 'text/css']],
  ['/sh.svg', ['sh.svg', 'image/svg+xml']],
  ['/littlelink/render.js', ['littlelink/render.js', 'text/javascript']],
  ['/littlelink/littlelink.css', ['littlelink/littlelink.css', 'text/css']],
  ['/littlelink/page.css', ['littlelink/page.css', 'text/css']],
  ['/littlelink/LICENSE.txt', ['littlelink/LICENSE.txt', 'text/plain']],
]);
for (const icon of icons) {
  const path = 'littlelink/icons/' + icon + '.svg';
  files.set('/' + path, [path, 'image/svg+xml']);
}

export async function asset(path, method, headers) {
  if (!files.has(path)) return null;
  const [file, type] = files.get(path);
  const body = method === 'HEAD' ? null : await readFile(new URL('../public/' + file, import.meta.url));
  return new Response(body, { headers: { ...headers, 'Content-Type': type + '; charset=utf-8' } });
}
