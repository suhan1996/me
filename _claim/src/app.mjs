import { prefix, email, destination } from './rules.mjs';

import { RateLimitError } from './neon-auth.mjs';

const portal = 'https://claim.nyu.sh';
const headers = {
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Content-Security-Policy': "default-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
};
const json = (body, status = 200) => Response.json(body, { status, headers });
const error = (message, status = 400) => json({ error: message }, status);
const unknown = () => new Response('Address not found.', { status: 404, headers });
const busy = () => error('Too many attempts. Please wait a minute and try again.', 429);

async function sendToSite(url, db) {
  const match = /^([a-z0-9-]+)\.nyu\.sh$/.exec(url.hostname);
  const name = match && prefix(match[1]);
  if (!name || url.pathname !== '/') return unknown();
  const row = await db.prepare('SELECT target FROM claims WHERE name = ?').bind(name).first();
  const location = destination(row?.target);
  // Only the stored target is ever used. Ignore incoming query parameters.
  return location ? new Response(null, { status: 302, headers: { ...headers, Location: location } }) : unknown();
}

async function available(db, name) {
  return !(await db.prepare('SELECT 1 AS taken FROM claims WHERE name = ?').bind(name).first());
}

async function api(request, url, env, auth) {
  const { DB, LIMITER } = env;
  if (url.pathname === '/api/check' && request.method === 'GET') {
    const name = prefix(url.searchParams.get('name'));
    if (!name) return error('Choose a different name. This one is invalid or reserved.');
    return json({ name, available: await available(DB, name) });
  }
  if (!['/api/send', '/api/confirm'].includes(url.pathname)) return unknown();
  if (request.method !== 'POST' || request.headers.get('Origin') !== portal ||
      request.headers.get('Content-Type')?.split(';')[0] !== 'application/json') {
    return error('Please use the form on claim.nyu.sh.', 403);
  }

  const limit = 8192;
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
  const owner = email(body?.email);
  if (!owner) return error('Enter your @nyu.edu address without a plus tag.');
  const name = prefix(body.name);
  if (!name) return error('That name is invalid or reserved.');
  const target = destination(body.target);
  if (!target || target.length > 2048) return error('Use a public https:// address outside nyu.sh.');
  const update = body.action === 'update';
  if (!update && body.action !== 'claim') return error('Choose a valid action.');

  const ip = request.headers.get('x-vercel-forwarded-for') || 'unknown';
  if (!(await LIMITER.limit({ key: ip })).success) return busy();
  if (url.pathname === '/api/send') {
    const free = await available(DB, name);
    if (!update && !free) return error('That name is taken. Try another.', 409);
    if (update && free) return error('Unclaimed. Select “Claim a name” to register it.', 409);
    if (env.allowSend && !await env.allowSend(owner)) return busy();
    // Only the separate local test adapter returns a code.
    const demoCode = await auth.send(owner);
    return json(demoCode ? { demoCode } : { sent: true });
  }
  if (typeof body.code !== 'string' || !/^\d{6}$/.test(body.code) ||
      await auth.verify(owner, body.code) !== owner) {
    return error('That code is incorrect or expired. Try again or request a new one.', 401);
  }

  if (update) {
    const result = await DB.prepare('UPDATE claims SET target = ? WHERE name = ? AND owner = ?')
      .bind(target, name, owner).run();
    if (!result.meta.changes) return error('This email doesn’t own that name.', 403);
  } else {
    // The unique constraints arbitrate concurrent requests, even after both passed /check.
    const result = await DB.prepare('INSERT INTO claims (name, owner, target) VALUES (?, ?, ?) ON CONFLICT DO NOTHING')
      .bind(name, owner, target).run();
    if (!result.meta.changes) {
      const existing = await DB.prepare('SELECT name FROM claims WHERE owner = ?').bind(owner).first();
      if (existing) return error('You already have ' + existing.name + '.nyu.sh. Choose “Edit a link” to update it.', 409);
      return error('Someone just claimed this name. Please choose another.', 409);
    }
  }
  return json({ name, target });
}

export async function handle(request, env, auth) {
  const url = new URL(request.url);
  try {
    const read = ['GET', 'HEAD'].includes(request.method);
    if (url.origin !== portal) {
      if (url.protocol !== 'https:' || url.port || !read) return unknown();
      return await sendToSite(url, env.DB);
    }
    if (url.pathname.startsWith('/api/')) return await api(request, url, env, auth);
    if (!read || !['/', '/app.js', '/sh.svg', '/style.css'].includes(url.pathname)) return unknown();
    const asset = await env.ASSETS.fetch(request);
    const response = new Response(asset.body, asset);
    for (const [key, value] of Object.entries(headers)) response.headers.set(key, value);
    return response;
  } catch (err) {
    if (err instanceof RateLimitError) return busy();
    return error('The service is unavailable. Please try again shortly.', 503);
  }
}
