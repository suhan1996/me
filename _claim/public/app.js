const byId = id => document.getElementById(id);
const field = byId('name');
const details = byId('details');
const verify = byId('verify');
const preview = ['127.0.0.1', 'localhost'].includes(location.hostname);
let update = false;
let pending;
let checking;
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
  letters(heading.firstElementChild, title);
  letters(heading.lastElementChild, chinese);
  byId('intro').textContent = intro;
  byId('error').textContent = '';
  heading.focus({ preventScroll: true });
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
  if (!response.ok) throw new Error(reply.error || 'Please try again.');
  return reply;
}
function check() {
  clearTimeout(checking);
  field.value = field.value.replace(/[A-Z]/g, c => c.toLowerCase());
  const name = field.value;
  byId('width').textContent = name || field.placeholder;
  if (!name.trim()) return status(update ? 'Enter the name you already own.' : '');
  status('Checking…');
  checking = setTimeout(async () => {
    try {
      const reply = await api('check?name=' + encodeURIComponent(name));
      if (field.value !== name) return;
      if (update) {
        if (reply.available) status('Unclaimed. Select “Claim a name” to register it.', 'error');
        else status('Use the email you claimed this name with.');
      } else {
        status(reply.available ? '✓ Available' : 'Taken. Try another name.', reply.available ? 'ok' : 'error');
      }
    } catch (err) {
      if (field.value === name) status(err.message, 'error');
    }
  }, 250);
}
function edit(isUpdate) {
  update = isUpdate;
  letters(byId('mode'), update ? 'claim a name' : 'edit a link');
  show(details, update ? 'edit your link' : 'choose your address', update ? '修改链接' : '自选域名');
  check();
  field.focus();
}
function busy(value) {
  sending = value;
  for (const el of document.querySelectorAll('button, input')) el.disabled = value;
  byId('error').textContent = '';
}

async function submit(event) {
  event.preventDefault();
  if (sending) return;
  busy(true);
  try {
    if (event.currentTarget === verify) {
      const saved = await api('confirm', { ...pending, code: byId('code').value });
      letters(address, saved.name + '.nyu.sh');
      address.href = preview ? '/preview/' + saved.name : 'https://' + saved.name + '.nyu.sh/';
      byId('saved').textContent = 'Points to ' + saved.target;
      show(byId('success'), preview ? 'preview ready' : update ? 'link updated' : 'it’s yours',
        preview ? '预览就绪' : update ? '链接已更新' : '领取成功',
        preview ? 'Click your address to try it locally. No live address was reserved.' : 'Your personal link is ready to share.');
    } else {
      pending = { name: field.value.trim(), email: byId('email').value.trim(), target: byId('target').value.trim(), action: update ? 'update' : 'claim' };
      const sent = await api('send', pending);
      letters(address, pending.name + '.nyu.sh');
      show(verify, 'verify your email', '验证邮箱', preview ? 'Use the test code below. No email was sent.' : 'Enter the six-digit code sent to ' + pending.email + '.');
      byId('demo').hidden = !preview;
      byId('demo').textContent = preview ? 'Test code · ' + sent.demoCode : '';
      byId('code').value = '';
      letters(byId('confirm'), update ? 'update link' : 'claim address');
    }
    busy(false);
    if (!verify.hidden) byId('code').focus();
  } catch (err) {
    busy(false);
    byId('error').textContent = err.message;
  }
}

if (preview) {
  byId('send').textContent = 'get a test code';
  byId('policy').textContent = 'Local preview · No email is sent or address reserved.';
}
for (const phrase of document.querySelectorAll('.letters')) letters(phrase);
field.addEventListener('input', check);
details.addEventListener('submit', submit);
verify.addEventListener('submit', submit);
byId('resend').addEventListener('click', submit);
byId('mode').addEventListener('click', () => edit(!update));
byId('change').addEventListener('click', () => edit(update));
byId('again').addEventListener('click', () => edit(true));
