import { prefix, email, destination } from './rules.mjs';
import { RateLimitError } from './neon-auth.mjs';
import { asset } from './assets.mjs';
import { readProfile } from './profile.mjs';
import { renderPage } from '../public/littlelink/render.js';

const portal = 'https://claim.nyu.sh';
const headers = {
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Content-Security-Policy': "default-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
};
const json = (body, status = 200) => Response.json(body, { status, headers });
const error = (message, status = 400) => json({ error: message }, status);
const unknown = () => new Response('Address not found.', { status: 404, headers });
const busy = () => error('Too many attempts. Please wait a minute and try again.', 429);

async function sendToSite(url, { DB, local }, method) {
  const match = /^([a-z0-9-]+)\.nyu\.sh$/.exec(url.hostname);
  const name = match && prefix(match[1]);
  if (!name || url.pathname !== '/') return unknown();
  const row = await DB.prepare('SELECT target, profile FROM claims WHERE name = ?').bind(name).first();
  if (row?.profile) {
    const profile = readProfile(JSON.parse(row.profile));
    if (!profile) return unknown();
    return new Response(method === 'HEAD' ? null : renderPage(name, profile, { local }), {
      headers: {
        ...headers, 'Content-Type': 'text/html; charset=utf-8',
        'Content-Security-Policy': "default-src 'none'; style-src 'self'; img-src 'self' data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'" +
          (profile.background ? "; frame-src 'self'" : ''),
      },
    });
  }
  const location = destination(row?.target);
  // Only the stored target is ever used. Ignore incoming query parameters.
  return location ? new Response(null, { status: 302, headers: { ...headers, Location: location } }) : unknown();
}

async function api(request, url, env, auth) {
  const { DB, LIMITER } = env;
  if (url.pathname === '/api/check' && request.method === 'GET') {
    const name = prefix(url.searchParams.get('name'));
    if (!name) return error('Choose a different name. This one is invalid or reserved.');
    const row = await DB.prepare('SELECT profile FROM claims WHERE name = ?').bind(name).first();
    const profile = row?.profile && readProfile(JSON.parse(row.profile));
    return json({ name, available: !row, ...(profile && { profile }) });
  }
  if (!['/api/send', '/api/confirm'].includes(url.pathname)) return unknown();
  if (request.method !== 'POST' || request.headers.get('Origin') !== portal ||
      request.headers.get('Content-Type')?.split(';')[0] !== 'application/json') {
    return error('Please use the form on claim.nyu.sh.', 403);
  }

  const limit = 100000;
  if (Number(request.headers.get('Content-Length')) > limit) return error('Request too large.', 413);
  if (!request.body) return error('Expected a JSON body.');
  // Streaming requests may omit Content-Length. Bound the bytes before parsing.
  const bytes = new Uint8Array(limit);
  let size = 0;
  for await (const chunk of request.body) {
    if (size + chunk.byteLength > limit) return error('Request too large.', 413);
    bytes.set(chunk, size);
    size += chunk.byteLength;
  }
  let body;
  try {
    body = JSON.parse(new TextDecoder().decode(bytes.subarray(0, size)));
  } catch {
    return error('Expected a JSON body.');
  }
  if (body?.profile === undefined && size > 8192) return error('Request too large.', 413);
  const owner = email(body?.email);
  if (!owner) return error('Enter your @nyu.edu address without a plus tag.');
  const name = prefix(body.name);
  if (!name) return error('That name is invalid or reserved.');
  const page = body.profile !== undefined;
  const profile = page ? readProfile(body.profile) : null;
  const target = page ? null : destination(body.target);
  if (page && (!profile || body.target !== undefined)) {
    return error('Check your name, photo, background and links. Use up to five public https:// links.');
  }
  if (!page && (!target || target.length > 2048)) return error('Use a public https:// address outside nyu.sh.');
  const sending = url.pathname === '/api/send';
  if (!(sending && body.action === undefined) && !['claim', 'update'].includes(body.action)) {
    return error('Please start again with your address.');
  }

  const ip = request.headers.get('x-vercel-forwarded-for') || 'unknown';
  if (!(await LIMITER.limit({ key: ip })).success) return busy();
  if (sending) {
    // Derive the confirmation step from public availability, never from the owner email.
    const existing = await DB.prepare('SELECT profile IS NOT NULL AS page FROM claims WHERE name = ?').bind(name).first();
    const action = existing ? 'update' : 'claim';
    if (body.action && body.action !== action) {
      return error('Availability changed. Check the address and try again.', 409);
    }
    if (env.allowSend && !await env.allowSend(owner)) return busy();
    // Only the separate local test adapter returns a code.
    const demoCode = await auth.send(owner);
    const result = demoCode ? { action, demoCode } : { action, sent: true };
    if (existing && Boolean(existing.page) !== page) result.replaces = page ? 'redirect' : 'page';
    return json(result);
  }
  if (typeof body.code !== 'string' || !/^\d{6}$/.test(body.code) ||
      await auth.verify(owner, body.code) !== owner) {
    return error('That code is incorrect or expired. Try again or request a new one.', 401);
  }

  const content = profile ? JSON.stringify(profile) : null;
  if (body.action === 'update') {
    const result = await DB.prepare('UPDATE claims SET target = ?, profile = ? WHERE name = ? AND owner = ?')
      .bind(target, content, name, owner).run();
    if (!result.meta.changes) return error('Use the email that claimed this address or choose another name.', 403);
  } else {
    // The unique constraints arbitrate concurrent requests, even after both passed /check.
    const result = await DB.prepare('INSERT INTO claims (name, owner, target, profile) VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING')
      .bind(name, owner, target, content).run();
    if (!result.meta.changes) {
      const existing = await DB.prepare('SELECT name FROM claims WHERE owner = ?').bind(owner).first();
      if (existing) return error('You already have ' + existing.name + '.nyu.sh. Enter that name to make changes.', 409);
      return error('Someone just claimed this name. Please choose another.', 409);
    }
  }
  return json(page ? { name, profile } : { name, target });
}

export async function handle(request, env, auth) {
  const url = new URL(request.url);
  try {
    const read = ['GET', 'HEAD'].includes(request.method);
    if (read && url.protocol === 'https:' && !url.port && url.hostname.endsWith('.nyu.sh') &&
        url.pathname.startsWith('/littlelink/')) {
      return await asset(url.pathname, request.method, headers, env.local ? undefined : url.origin) ?? unknown();
    }
    if (url.origin !== portal) {
      if (url.protocol !== 'https:' || url.port || !read) return unknown();
      return await sendToSite(url, env, request.method);
    }
    if (url.pathname === '/mcp') {
      const { handleMcp } = await import('./mcp.mjs');
      return await handleMcp(request, { local: env.local });
    }
    if (url.pathname.startsWith('/api/')) return await api(request, url, env, auth);
    return read ? await asset(url.pathname, request.method, headers) ?? unknown() : unknown();
  } catch (err) {
    if (err instanceof RateLimitError) return busy();
    return error('The service is unavailable. Please try again shortly.', 503);
  }
}
