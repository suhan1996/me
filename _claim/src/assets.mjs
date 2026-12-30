import { readFile } from 'node:fs/promises';
import { icons } from '../public/littlelink/render.js';

// Explicit public files shared by Vercel and the local preview.
const files = new Map([
  ['/', ['index.html', 'text/html']],
  ['/app.js', ['app.js', 'text/javascript']],
  ['/style.css', ['style.css', 'text/css']],
  ['/sh.svg', ['sh.svg', 'image/svg+xml']],
  ['/littlelink/render.js', ['littlelink/render.js', 'text/javascript']],
  ['/littlelink/example.js', ['littlelink/example.js', 'text/javascript']],
  ['/littlelink/background.html', ['littlelink/background.html', 'text/html']],
  ['/littlelink/background.css', ['littlelink/background.css', 'text/css']],
  ['/littlelink/background.js', ['littlelink/background.js', 'text/javascript']],
  ['/littlelink/sketch.js', ['littlelink/sketch.js', 'text/javascript']],
  ['/littlelink/parser.js', ['../node_modules/acorn/dist/acorn.mjs', 'text/javascript']],
  ['/littlelink/acorn-LICENSE.txt', ['../node_modules/acorn/LICENSE', 'text/plain']],
  ['/littlelink/p5.min.js', ['../node_modules/p5/lib/p5.min.js', 'text/javascript']],
  ['/littlelink/p5-LICENSE.txt', ['../node_modules/p5/license.txt', 'text/plain']],
  ['/littlelink/littlelink.css', ['littlelink/littlelink.css', 'text/css']],
  ['/littlelink/page.css', ['littlelink/page.css', 'text/css']],
  ['/littlelink/LICENSE.txt', ['littlelink/LICENSE.txt', 'text/plain']],
]);
for (const icon of icons) {
  const path = 'littlelink/icons/' + icon + '.svg';
  files.set('/' + path, [path, 'image/svg+xml']);
}

export async function asset(path, method, headers, origin) {
  if (!files.has(path)) return null;
  const [file, type] = files.get(path);
  const body = method === 'HEAD' ? null : await readFile(new URL('../public/' + file, import.meta.url));
  const result = { ...headers, 'Content-Type': type + '; charset=utf-8' };
  if (path === '/littlelink/background.html') {
    // A fixed runner receives only the sketch via a fragment, never the owner's form.
    const sources = origin || 'http://127.0.0.1:8070 http://localhost:8070';
    result['Content-Security-Policy'] = "default-src 'none'; sandbox allow-scripts; base-uri 'none'; form-action 'none'; " +
      'frame-ancestors ' + sources + '; script-src ' + sources + '; style-src ' + sources;
    result['Permissions-Policy'] = 'camera=(), microphone=(), geolocation=(), payment=(), usb=()';
    result['X-Robots-Tag'] = 'noindex';
  } else if (path.startsWith('/littlelink/') && (type === 'text/javascript' || type === 'text/css')) {
    // Module scripts inside sandboxed frames come from an opaque origin.
    result['Access-Control-Allow-Origin'] = '*';
    if (path.endsWith('/p5.min.js') || path.endsWith('/parser.js')) result['Cache-Control'] = 'public, max-age=86400';
  }
  return new Response(body, { headers: result });
}
