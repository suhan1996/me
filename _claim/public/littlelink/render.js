// Adapted from LittleLink v3.11.0 (Seth Cottle, MIT). See LICENSE.txt.
// All drawing is confined to a separate sandbox. The profile itself stays script-free.
const brands = new Map([
  ['github.com', 'github'], ['linkedin.com', 'linkedin'], ['instagram.com', 'instagram'],
  ['youtube.com', 'youtube'], ['youtu.be', 'youtube'], ['spotify.com', 'spotify'],
  ['bsky.app', 'bluesky'], ['x.com', 'x'], ['twitter.com', 'x'], ['tiktok.com', 'tiktok'],
  ['threads.com', 'threads'], ['threads.net', 'threads'], ['facebook.com', 'facebook'],
  ['medium.com', 'medium'], ['substack.com', 'substack'], ['behance.net', 'behance'],
  ['dribbble.com', 'dribbble'], ['figma.com', 'figma'], ['notion.site', 'notion'],
  ['notion.so', 'notion'], ['soundcloud.com', 'soundcloud'],
]);
const styles = { linkedin: 'linked', facebook: 'faceb', youtube: 'yt', 'generic-website': 'default' };
export const icons = new Set([...brands.values(), 'generic-website']);

const escapes = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const escape = value => value.replace(/[&<>"']/g, c => escapes[c]);

function button({ label, url }, draft) {
  const address = new URL(url);
  if (address.protocol !== 'https:') return '';
  const host = address.hostname.replace(/^www\./, '');
  const icon = brands.get(host) || brands.get(host.split('.').slice(-2).join('.')) || 'generic-website';
  const target = draft ? '' : ` href="${escape(address.href)}" rel="ugc nofollow noreferrer"`;
  return `<a class="button button-${styles[icon] || icon}"${target}>
    <img class="icon" src="/littlelink/icons/${icon}.svg" alt=""><span dir="auto">${escape(label || host)}</span>
  </a>`;
}

export function decodeSketch(value) {
  if (value.length > 5462 || !/^[A-Za-z0-9_-]+$/.test(value)) throw new Error('Invalid background link.');
  const binary = atob(value.replaceAll('-', '+').replaceAll('_', '/'));
  return new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(binary, c => c.charCodeAt(0)));
}

export function backgroundUrl(source) {
  const bytes = new TextEncoder().encode(source);
  const data = btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
  return '/littlelink/background.html#' + data;
}

function backgroundFrame(source) {
  return `<iframe class="background" sandbox="allow-scripts" aria-hidden="true" tabindex="-1"
    title="Animated background" referrerpolicy="no-referrer" src="${backgroundUrl(source)}"></iframe>`;
}

export function renderPage(name, { displayName, photo, bio, links, background }, { draft = false, local = false } = {}) {
  const portal = local ? '/' : 'https://claim.nyu.sh/';
  const theme = /^\s*\/\/ *theme: *dark *(?:\r?\n|$)/i.test(background) ? 'dark' : 'auto';
  const title = escape(displayName);
  const handle = escape(name) + '.nyu.sh';
  const avatar = photo
    ? `<img class="avatar avatar--rounded" alt="" src="${escape(photo)}" width="112" height="112">`
    : `<div class="avatar monogram" aria-hidden="true">${escape(Array.from(displayName)[0].toUpperCase())}</div>`;
  return `<!doctype html>
<html lang="en" class="theme-${theme}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${title} · ${handle}</title>
  <meta name="description" content="${escape(bio || displayName)}">
  <link rel="stylesheet" href="/littlelink/littlelink.css">
  <link rel="stylesheet" href="/littlelink/page.css">
</head>
<body${background ? (draft ? ' class="themed draft"' : ' class="themed"') : ''}>
  ${background && !draft ? backgroundFrame(background) : ''}
  <div class="container"><div class="column">
    <main>
      ${avatar}
      <h1 dir="auto">${title}</h1>
      <div class="handle">${handle}</div>
      ${bio ? `<p dir="auto">${escape(bio)}</p>` : ''}
      ${links.length ? `<nav class="button-stack" aria-label="Links">${links.map(link => button(link, draft)).join('')}</nav>` : ''}
    </main>
    <footer>Personal page on ${draft ? 'nyu.sh' : `<a href="${portal}">nyu.sh</a>
      <a href="${portal}?name=${encodeURIComponent(name)}">edit page</a>
      <a href="mailto:hansu@alum.mit.edu?subject=Feedback%20on%20${encodeURIComponent(handle)}">Feedback</a>`}</footer>
  </div></div>
</body>
</html>`;
}
