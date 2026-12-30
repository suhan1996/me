import { createServer } from 'node:http';
import { pipeline } from 'node:stream/promises';
import { handle } from './src/app.mjs';
import { prefix } from './src/rules.mjs';
import { previewEnv } from './test/dev-env.mjs';

const { env, auth } = previewEnv();
env.local = true;
const site = 'https://claim.nyu.sh';

createServer(async (req, res) => {
  try {
    const { host, origin } = req.headers;
    if (!['127.0.0.1:8070', 'localhost:8070'].includes(host) || !req.url.startsWith('/')) {
      return res.writeHead(400).end();
    }
    const publicAsset = req.method === 'GET' && origin === 'null' && req.url.startsWith('/littlelink/');
    if (!publicAsset && origin !== undefined && origin !== `http://${host}`) {
      return res.writeHead(403).end();
    }

    let url = new URL(site + req.url);
    if (publicAsset && !url.pathname.startsWith('/littlelink/')) return res.writeHead(403).end();
    const match = /^\/preview\/([^/]+)\/?$/.exec(url.pathname);
    if (match) {
      const name = prefix(match[1]);
      if (!name) return res.writeHead(404).end();
      url = new URL(`https://${name}.nyu.sh/`);
    }
    const headers = new Headers(req.headers);
    headers.set('host', url.host);
    if (origin) headers.set('origin', site);
    const { method } = req;
    const body = method === 'GET' || method === 'HEAD' ? undefined : req;
    const request = new Request(url, { method, headers, body, duplex: 'half' });
    const response = await handle(request, env, auth);
    res.statusCode = response.status;
    res.setHeaders(response.headers);
    if (!response.body || method === 'HEAD') return res.end();
    await pipeline(response.body, res);
  } catch (error) {
    console.error(error);
    if (!res.headersSent) res.writeHead(500).end('Preview failed');
    else res.destroy();
  }
}).listen(8070, '127.0.0.1', () => {
  console.log('Local preview at http://127.0.0.1:8070/ — codes are simulated and data resets on restart.');
});
