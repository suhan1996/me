import assert from 'node:assert/strict';
import test from 'node:test';
import { destination, email, prefix } from '../src/rules.mjs';

function rejects(rule, inputs) {
  for (const input of inputs) assert.equal(rule(input), null, JSON.stringify(input));
}

test('validators reject missing or non-string values', () => {
  for (const rule of [prefix, email, destination]) {
    rejects(rule, [undefined, null, {}, [], ['alex'], false, 42, '', '   ']);
  }
});

test('prefix normalizes one DNS label within length limits', () => {
  assert.equal(prefix('  Jo--42  '), 'jo--42');
  assert.equal(prefix('0'), '0');
  assert.equal(prefix('X'.repeat(63)), 'x'.repeat(63));
  rejects(prefix, ['x'.repeat(64), '-', '-x', 'x-', 'a.b', '_x', 'a b', 'á', 'K', 'XN--abc']);
});

test('service and institutional names are reserved case-insensitively', () => {
  rejects(prefix, [
    'WWW', ' claim ', 'NYU', 'admin', 'Login', 'sso', 'mail', 'admissions',
    'it', 'support', 'financialaid', 'financial-aid', 'bursar', 'portfolio', 'han', 'ima', 'matrix', 'matrix2',
  ]);
  assert.equal(prefix('rita'), 'rita');
});

test('email accepts a single mailbox on exactly nyu.edu and rejects aliases', () => {
  assert.equal(email(' Jo.Test_2-A@NYU.EDU '), 'jo.test_2-a@nyu.edu');
  assert.equal(email('jd123@nyu.edu'), 'jd123@nyu.edu');
  rejects(email, [
    'a@school.nyu.edu', 'a@fakenyu.edu', 'a@nyu.edu.evil.com', 'a@nyu.edu.',
    'a@evil.com@nyu.edu', 'a+tag@nyu.edu', 'a+b@nyu.edu', 'a @nyu.edu',
    'a@nyu.edu\r\nBcc:b@nyu.edu', '@nyu.edu', '.a@nyu.edu', 'a.@nyu.edu',
    'a..b@nyu.edu', 'a'.repeat(65) + '@nyu.edu',
  ]);
});

test('destination normalizes public HTTPS links while preserving path, query and fragment', () => {
  assert.equal(destination(' HTTPS://Example.ORG:443/a/../my page?q=a@b#x '),
    'https://example.org/my%20page?q=a@b#x');
  assert.equal(destination('https://bücher.de'), 'https://xn--bcher-kva.de/');
  for (const host of ['nyu.edu', 'nyu.sh.example.org', 'anynyu.sh', '8.8.8.8',
    '172.32.0.1', '[2606:4700:4700::1111]']) {
    assert.equal(destination('https://' + host), 'https://' + host + '/');
  }
});

test('destination requires an explicit HTTPS authority without credentials or unusual ports', () => {
  rejects(destination, [
    'example.org', '//example.org', 'http://example.org', 'https:example.org',
    'javascript:alert(1)', 'https:///example.org', 'https://example.org:8443',
    'https://user:pass@example.org', 'https://user@example.org', 'https://@example.org',
    'https://example.org\\@evil.org', 'https://example.org/\r\nheader',
    'https://exa\tmple.org', 'https://example.org/\x00', 'https://bad host.com',
    'https://example..org', 'https://-example.org', 'https://example.org..',
  ]);
});

test('destination blocks local hostnames and direct loops after URL normalization', () => {
  for (const host of ['NYU.SH', 'nyu.sh.', 'a.b.nyu.sh', 'a.NYU.sh.:443', '%6eyu.sh',
    'nyu。sh', 'localhost', 'a.localhost', 'intranet.', 'printer.local', 'intranet']) {
    assert.equal(destination('https://' + host + '/path'), null, host);
  }
});

test('destination blocks non-public IPv4 and IPv6 literals, including alternative spellings', () => {
  for (const host of [
    '0', '127.0.0.1', '127.1', '0177.0.0.1', '0x7f000001', '2130706433',
    '10.1.2.3', '100.64.0.1', '169.254.169.254', '172.31.255.255', '192.168.1.1',
    '192.0.2.1', '198.19.1.2', '198.51.100.1', '203.0.113.2', '224.0.0.1', '255.255.255.255',
    '[::]', '[::1]', '[::ffff:127.0.0.1]', '[fc00::1]', '[fe80::1]', '[ff02::1]',
    '[2001:db8::1]', '[3fff::1]', '[2002:7f00:1::]',
  ]) assert.equal(destination('https://' + host), null, host);
});
