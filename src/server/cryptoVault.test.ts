import test from 'node:test';
import assert from 'node:assert/strict';
import { maskApiKey, parseCookieHeader, sealPayload, unsealPayload } from './cryptoVault';

test('sealPayload and unsealPayload round-trip encrypted payloads safely', () => {
  const original = { mode: 'live', fileId: 987654, fileName: 'test.srt' };
  const token = sealPayload(original);
  assert.ok(!token.includes('987654'));
  assert.ok(!token.includes('test.srt'));

  const decoded = unsealPayload<typeof original>(token);
  assert.deepEqual(decoded, original);

  // Tampering fails authentication tag verification
  const tampered = token.slice(0, -2) + (token.endsWith('aa') ? 'bb' : 'aa');
  assert.equal(unsealPayload(tampered), null);
});

test('maskApiKey masks secrets while keeping last 4 chars', () => {
  assert.equal(maskApiKey('os_secret_key_9876'), '••••••••9876');
  assert.equal(maskApiKey('abcd'), '••••');
  assert.equal(maskApiKey(''), null);
});

test('parseCookieHeader parses cookies accurately', () => {
  const parsed = parseCookieHeader('foo=bar; ss_vault=abc%3D123; theme=dark');
  assert.equal(parsed.foo, 'bar');
  assert.equal(parsed.ss_vault, 'abc=123');
  assert.equal(parsed.theme, 'dark');
});
