import { renderPage, decodeSketch, backgroundUrl } from './littlelink/render.js';
import { exampleSketch } from './littlelink/example.js';

const byId = id => document.getElementById(id);
const field = byId('name');
const details = byId('details');
const verify = byId('verify');
const page = byId('page');
const site = byId('site');
const links = byId('links');
const draft = byId('draft');
const displayName = byId('displayName');
const background = byId('background');
const art = byId('art');
const artStatus = byId('artStatus');
const frame = byId('profileFrame');
const artFrame = byId('artFrame');
let savedArt = '';
let checkedArt = '';
let inPreview = '';
let previewTimer;
let openingSketch = false;
const errorText = byId('error');
const preview = ['127.0.0.1', 'localhost'].includes(location.hostname);
let pending;
let checking;
let photo = '';
let sending = false;
const address = document.querySelector('.address');
const heading = byId('heading');
const palette = ['red', 'green', 'blue'];
const remaining = [];

// Match the homepage's shuffled, per-letter hover colors.
function letters(element, text = element.textContent) {
  if (element.matches('button, a')) element.setAttribute('aria-label', text);
  element.replaceChildren(...Array.from(text, character => {
    if (character === ' ') return character;
    if (!remaining.length) remaining.push(...palette);
    const letter = document.createElement('span');
    const pick = Math.floor(Math.random() * remaining.length);
    letter.className = 'hv ' + remaining.splice(pick, 1)[0];
    letter.textContent = character;
    return letter;
  }));
}

function show(step, title, chinese, intro = '') {
  for (const section of [details, verify, byId('success')]) section.hidden = section !== step;
  document.querySelector('.handle').hidden = step !== details;
  address.hidden = step === details;
  if (step !== byId('success')) address.removeAttribute('href');
  heading.hidden = step === details;
  if (!heading.hidden) {
    letters(heading.firstElementChild, title);
    letters(heading.lastElementChild, chinese);
    heading.focus({ preventScroll: true });
  }
  byId('intro').textContent = intro;
  byId('error').textContent = '';
}
function status(message, state = '') {
  byId('status').textContent = message;
  byId('status').dataset.state = state;
}
async function api(path, payload) {
  const response = await fetch('/api/' + path, payload && {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload)
  });
  const reply = await response.json();
  if (!response.ok) {
    const error = new Error(reply.error || 'Please try again.');
    error.status = response.status;
    throw error;
  }
  return reply;
}
function check(prefill = false) {
  clearTimeout(checking);
  byId('load').hidden = true;
  field.value = field.value.replace(/[A-Z]/g, c => c.toLowerCase());
  const name = field.value;
  byId('width').textContent = name || field.placeholder;
  if (!name.trim()) return status('');
  status('Checking…');
  checking = setTimeout(async () => {
    try {
      const reply = await api('check?name=' + encodeURIComponent(name));
      if (field.value !== name) return;
      if (reply.available) {
        status('✓ Available', 'ok');
        if (openingSketch) openImportedSketch();
        return;
      }
      status('Already claimed. Use the original email to edit.');
      const hasDraft = Boolean(background.value.trim());
      // Only prefill an explicit edit link. Partial prefixes typed in the form may belong to someone else.
      const canPrefill = prefill && !sending && !page.hidden && !displayName.value &&
        !byId('bio').value && !photo && !links.childElementCount;
      if (reply.profile) {
        byId('load').onclick = () => loadPage(reply.profile);
        byId('load').hidden = false;
        if (canPrefill) loadPage(reply.profile);
      } else if (canPrefill && !hasDraft) {
        choose(false);
      }
      if (openingSketch) openImportedSketch();
    } catch (err) {
      if (field.value === name) status(err.message, 'error');
    }
  }, 250);
}
function showDetails(focus = field) {
  show(details);
  byId('code').value = '';
  check();
  focus.focus();
  focus.select();
}
function busy(value) {
  sending = value;
  for (const el of document.querySelectorAll('button, input, textarea')) el.disabled = value;
  errorText.textContent = '';
}

function choose(create) {
  page.disabled = page.hidden = !create;
  site.disabled = site.hidden = create;
  byId('pageChoice').setAttribute('aria-pressed', String(create));
  byId('siteChoice').setAttribute('aria-pressed', String(!create));
  errorText.textContent = '';
}

function addLink({ label = '', url = '' } = {}) {
  if (links.childElementCount >= 5) return;
  const row = byId('linkRow').content.firstElementChild.cloneNode(true);
  const [title, address] = row.querySelectorAll('input');
  title.value = label;
  address.value = url;
  row.querySelector('button').onclick = () => {
    row.remove();
    byId('add').hidden = false;
    byId('add').focus();
  };
  links.append(row);
  byId('add').hidden = links.childElementCount >= 5;
  return title;
}

function setPhoto(value) {
  photo = value;
  byId('photo').value = '';
  const avatar = byId('photoPreview');
  if (value) avatar.src = value;
  else avatar.removeAttribute('src');
  avatar.hidden = byId('removePhoto').hidden = !value;
  byId('photoText').hidden = Boolean(value);
  byId('photo').setAttribute('aria-label', value ? 'Change photo' : 'Add a photo');
}

async function readPhoto() {
  const file = byId('photo').files[0];
  if (!file) return;
  if (file.size > 10 * 1024 * 1024 || !['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
    byId('photo').value = '';
    errorText.textContent = 'Use a JPEG, PNG or WebP photo up to 10 MB.';
    return;
  }
  busy(true);
  let image;
  try {
    image = await createImageBitmap(file);
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 256;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, 256, 256);
    const side = Math.min(image.width, image.height);
    ctx.drawImage(image, (image.width - side) / 2, (image.height - side) / 2, side, side, 0, 0, 256, 256);
    const jpeg = canvas.toDataURL('image/jpeg', .84);
    setPhoto(jpeg.length <= 80000 ? jpeg : canvas.toDataURL('image/jpeg', .65));
    busy(false);
  } catch {
    busy(false);
    byId('photo').value = '';
    errorText.textContent = 'Could not read that photo. Try a different image.';
  } finally {
    image?.close();
  }
}

function loadPage(profile) {
  choose(true);
  displayName.value = profile.displayName;
  displayName.setCustomValidity('');
  byId('bio').value = profile.bio;
  setPhoto(profile.photo);
  links.replaceChildren();
  byId('add').hidden = false;
  for (const link of profile.links) addLink(link);
  if (!background.value.trim() || background.value === savedArt) {
    setArt(profile.background || '');
    checkedArt = savedArt = background.value;
  }
  byId('load').hidden = true;
}

function content(previewName = '') {
  const inputs = page.hidden ? [byId('target')] : [...links.querySelectorAll('input[type=url]')];
  if (!page.hidden && !previewName) {
    displayName.setCustomValidity(displayName.value.trim() ? '' : 'Enter your display name.');
    if (!displayName.reportValidity()) return;
  }
  for (const input of inputs) {
    input.setCustomValidity(/^https:\/\//i.test(input.value.trim()) ? '' : 'Use a public https:// address.');
    if (!input.reportValidity()) return;
  }
  if (page.hidden) return { target: byId('target').value.trim() };
  return {
    profile: {
      displayName: displayName.value.trim() || previewName, bio: byId('bio').value.trim(), photo,
      ...(background.value.trim() ? { background: background.value } : {}),
      links: inputs.map(input => ({ label: input.previousElementSibling.value.trim(), url: input.value.trim() })),
    },
  };
}

// Keep the example entirely in the preview, independent of any real claim for “violet”.
const violetExample = {
  displayName: 'Violet Chen',
  bio: 'I make small games and photograph the city at night.',
  links: [
    { label: 'GitHub', url: 'https://github.com/' },
    { label: 'Instagram', url: 'https://www.instagram.com/' },
    { label: 'Game jams', url: 'https://itch.io/jams' },
  ],
};

function clearImportedLink() {
  if (location.hash.startsWith('#p5=')) history.replaceState(null, '', location.pathname + location.search);
}
function updateArtLabel() {
  const active = Boolean(background.value.trim());
  byId('clearArt').hidden = !active;
  byId('sample').hidden = active;
  byId('artLabel').textContent = active ? 'edit background' : '+ background';
  byId('artError').textContent = '';
  errorText.textContent = '';
}
function setArt(value) {
  background.value = value;
  updateArtLabel();
}

function showArtError(message) {
  art.open = true;
  background.focus();
  byId('artError').textContent = message;
}
async function previewPage() {
  const source = background.value.trim() ? background.value : '';
  if (source) {
    try {
      const { validateSketch } = await import('./littlelink/sketch.js');
      validateSketch(source);
    } catch (error) {
      return showArtError(error.message);
    }
    if (source !== background.value || page.hidden || details.hidden || draft.open) return;
  }
  const empty = !photo && !displayName.value.trim() && !byId('bio').value.trim() &&
    ![...links.querySelectorAll('input')].some(input => input.value.trim());
  const example = empty && (!source || !field.value.trim());
  const profile = example ? { ...violetExample, background: source } :
    content(source ? field.value.trim() || 'Your name' : '')?.profile;
  if (!profile) return;
  const name = example ? 'violet' : field.value.trim() || field.placeholder;
  byId('previewTitle').textContent = example ? 'Example page' : 'nyu.sh preview';
  frame.title = example ? 'Violet Chen example page' : 'Your page preview';
  inPreview = source;
  errorText.textContent = '';
  artFrame.hidden = !source;
  byId('useArt').hidden = true;
  artStatus.hidden = !source;
  artStatus.removeAttribute('data-error');
  if (source) {
    byId('artError').textContent = '';
    artStatus.textContent = 'Loading background…';
    previewTimer = setTimeout(artFailed, 12000);
    artFrame.src = backgroundUrl(source);
  }
  frame.srcdoc = renderPage(name, profile, { draft: true });
  draft.showModal();
}

function artFailed() {
  checkedArt = '';
  byId('useArt').hidden = true;
  artStatus.textContent = 'Background unavailable. Check your sketch and try again.';
  artStatus.setAttribute('data-error', '');
}
// Pass gestures to the artwork unless the preview needs to scroll to show all links.
function fitPreview() {
  const body = frame.contentDocument?.body;
  frame.classList.toggle('scrollable', Boolean(body && body.scrollHeight > frame.clientHeight + 1));
}
frame.addEventListener('load', fitPreview);
new ResizeObserver(fitPreview).observe(frame);
window.addEventListener('message', event => {
  if (!draft.open || !inPreview || event.origin !== 'null' || event.source !== artFrame.contentWindow) return;
  if (event.data === 'nyush:background-ready') {
    clearTimeout(previewTimer);
    checkedArt = inPreview;
    artStatus.hidden = true;
    byId('useArt').hidden = false;
  } else if (event.data === 'nyush:background-error') {
    clearTimeout(previewTimer);
    artStatus.hidden = false;
    artFailed();
  }
});
draft.addEventListener('close', () => {
  clearTimeout(previewTimer);
  inPreview = '';
  artFrame.removeAttribute('src');
  frame.removeAttribute('srcdoc');
});

function openImportedSketch() {
  openingSketch = false;
  if (background.value && !details.hidden && !page.hidden && !draft.open) previewPage();
}

async function copyPrompt() {
  const prompt = byId('prompt');
  try {
    await navigator.clipboard.writeText(prompt.value);
    byId('copy').textContent = 'copied';
  } catch {
    prompt.focus();
    prompt.select();
    byId('copy').textContent = 'select copy on your device';
  }
  setTimeout(() => { byId('copy').textContent = 'copy prompt'; }, 3000);
}

async function submit(event) {
  event.preventDefault();
  if (sending) return;
  const confirming = event.currentTarget === verify;
  const data = confirming ? pending : content();
  if (!data) return;
  if (!confirming && data.profile?.background && data.profile.background !== checkedArt) {
    return previewPage();
  }
  busy(true);
  try {
    if (confirming) {
      const saved = await api('confirm', { ...pending, code: byId('code').value });
      savedArt = saved.profile?.background || '';
      setArt(savedArt);
      checkedArt = savedArt;
      clearImportedLink();
      const update = pending.action === 'update';
      letters(address, saved.name + '.nyu.sh');
      address.href = preview ? '/preview/' + saved.name : 'https://' + saved.name + '.nyu.sh/';
      byId('saved').textContent = saved.profile ? saved.profile.displayName : 'Points to ' + saved.target;
      show(byId('success'), preview ? 'preview ready' : update ? 'address updated' : 'it’s yours',
        preview ? '预览就绪' : update ? '已更新' : '领取成功',
        preview ? 'Click your address to try it locally. No live address was reserved.' : 'Your personal link is ready to share.');
    } else {
      data.name = field.value.trim();
      data.email = byId('email').value.trim();
      const sent = await api('send', data);
      pending = { ...data, action: sent.action };
      letters(address, pending.name + '.nyu.sh');
      show(verify, 'verify your email', '验证邮箱', preview ? 'Use the test code below. No email was sent.' : 'Enter the six-digit code sent to ' + pending.email + '.');
      byId('demo').hidden = !preview;
      byId('demo').textContent = preview ? 'Test code · ' + sent.demoCode : '';
      byId('code').value = '';
      const update = sent.action === 'update';
      byId('review').textContent = (data.profile ? 'Personal page for ' + data.profile.displayName : 'Redirect to ' + data.target) +
        (data.profile?.background ? ' with a public p5.js background' : '') +
        (sent.replaces ? '. This will replace your current ' + sent.replaces + '.' : '');
      letters(byId('confirm'), data.profile ? (update ? 'update page' : 'publish page') : (update ? 'update link' : 'claim address'));
    }
    busy(false);
    if (!verify.hidden) byId('code').focus();
  } catch (err) {
    busy(false);
    if (confirming && [403, 409].includes(err.status)) showDetails();
    byId('error').textContent = err.message;
  }
}

if (preview) {
  byId('send').textContent = 'get a test code';
  byId('policy').textContent = 'Local preview · No email is sent or address reserved.';
}
for (const phrase of document.querySelectorAll('.letters')) letters(phrase);
field.addEventListener('input', () => check());
details.addEventListener('input', event => event.target.setCustomValidity(''));
byId('pageChoice').onclick = () => choose(true);
byId('siteChoice').onclick = () => choose(false);
byId('add').onclick = () => addLink()?.focus();
byId('photo').onchange = readPhoto;
byId('removePhoto').onclick = () => setPhoto('');
byId('preview').onclick = previewPage;
background.addEventListener('input', () => {
  clearImportedLink();
  updateArtLabel();
});
byId('sample').onclick = () => {
  setArt(exampleSketch);
  previewPage();
};
byId('clearArt').onclick = () => {
  clearImportedLink();
  setArt('');
  art.open = false;
  art.querySelector('summary').focus();
};
byId('mcp').onclick = async () => {
  const endpoint = location.origin + '/mcp';
  try {
    await navigator.clipboard.writeText(endpoint);
    byId('mcp').textContent = 'copied';
    setTimeout(() => { byId('mcp').textContent = 'copy MCP URL'; }, 2200);
  } catch {
    errorText.textContent = 'MCP URL · ' + endpoint;
  }
};
byId('close').onclick = () => draft.close();
byId('useArt').onclick = () => {
  draft.close();
  art.open = false;
  if (!field.value.trim()) field.focus();
  else if (!displayName.value.trim()) displayName.focus();
  else if (!byId('email').value.trim()) byId('email').focus();
  else byId('send').focus();
};
byId('copy').onclick = copyPrompt;
details.addEventListener('submit', submit);
verify.addEventListener('submit', submit);
byId('resend').addEventListener('click', submit);
byId('change').addEventListener('click', () => showDetails());
byId('again').addEventListener('click', () => showDetails(page.hidden ? byId('target') : displayName));
const requested = new URLSearchParams(location.search).get('name');
if (location.hash.startsWith('#p5=')) {
  try {
    setArt(decodeSketch(location.hash.slice(4)));
    openingSketch = true;
    art.open = true;
  } catch {
    showArtError('This background link is incomplete. Ask your AI for a new preview link.');
  }
}
if (requested && requested.length <= 63) {
  field.value = requested;
  check(true);
} else if (openingSketch) {
  openImportedSketch();
}
