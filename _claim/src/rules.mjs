const reserved = new Set([
  'www', 'claim', 'api', 'admin', 'root', 'abuse', 'postmaster', 'webmaster',
  'ns1', 'ns2', 'smtp', 'imap', 'pop', 'mail', 'webmail', 'email',
  'nyu', 'nyush', 'nyu-shanghai', 'nyuad', 'official', 'home', 'portal',
  'login', 'signin', 'sso', 'auth', 'account', 'accounts', 'password',
  'reset', 'verify', 'netid', 'mfa', 'duo', 'security', 'vpn', 'it',
  'support', 'help', 'helpdesk', 'admissions', 'admission', 'apply',
  'financialaid', 'financial-aid', 'bursar', 'registrar', 'housing',
  'albert', 'brightspace', 'classes', 'library', 'studenthealth',
  'payroll', 'hr', 'payments', 'billing', 'emergency', 'publicsafety',
  'matrix', 'matrix2', 'han', 'ima', 'nyu-sh-claim',
  'suhan', 'hansu', 'portfolio', 'politicsofcode',
]);

const label = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i;

export function prefix(value) {
  if (typeof value !== 'string' || !label.test(value.trim())) return null;
  const name = value.trim().toLowerCase();
  return name.startsWith('xn--') || reserved.has(name) ? null : name;
}

export function email(value) {
  if (typeof value !== 'string') return null;
  const address = value.trim();
  const match = /^([a-z0-9_-]+(?:\.[a-z0-9_-]+)*)@nyu\.edu$/i.exec(address);
  return match && match[1].length <= 64 ? address.toLowerCase() : null;
}

// URL has already expanded abbreviated, octal, and hexadecimal IPv4 literals.
function publicIPv4(host) {
  const [a, b, c, d] = host.split('.').map(Number);
  if (a === 192 && b === 0 && c === 0) return d === 9 || d === 10;
  return !(a === 0 || a === 10 || a === 127 || a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && (b === 168 || (b === 0 && c === 2) || (b === 88 && c === 99))) ||
    (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) ||
    (a === 203 && b === 0 && c === 113));
}

function publicIPv6(host) {
  // Ordinary global unicast, excluding special-use and documentation ranges.
  const [a, b] = host.slice(1, -1).split(':', 2).map(part => parseInt(part || '0', 16));
  return a >= 0x2000 && a < 0x4000 && a !== 0x2002 &&
    !(a === 0x2001 && (b < 0x200 || b === 0xdb8)) &&
    !(a === 0x3fff && b < 0x1000);
}

function allowedHost(host) {
  if (host.startsWith('[')) return publicIPv6(host);
  if (/^\d+\.\d+\.\d+\.\d+$/.test(host)) return publicIPv4(host);
  if (host === 'nyu-sh-claim.vercel.app') return false;
  if (/(^|\.)(nyu\.sh|localhost|local)$/.test(host)) return false;
  return host.length <= 253 && host.includes('.') && host.split('.').every(part => label.test(part));
}

export function destination(value) {
  if (typeof value !== 'string' || /[\x00-\x1f\x7f-\x9f\\]/.test(value)) return null;
  const input = value.trim();
  const authority = /^https:\/\/([^/?#]+)/i.exec(input);
  if (!authority || authority[1].includes('@')) return null;
  let url;
  try {
    url = new URL(input);
  } catch {
    return null;
  }
  // URL normalizes an explicit :443 to the empty string.
  if (url.port || url.username || url.password) return null;
  const host = url.hostname.replace(/\.$/, '');
  return allowedHost(host) ? url.href : null;
}
