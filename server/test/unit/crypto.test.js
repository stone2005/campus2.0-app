import test from 'node:test';
import assert from 'node:assert/strict';
import {
  decryptSecret,
  encryptSecret,
  generateRecoveryCodes,
  hashRecoveryCode,
  safeEqual,
  sha256Hex
} from '../../src/utils/crypto.js';

test('sha256Hex is deterministic', () => {
  assert.equal(sha256Hex('abc'), sha256Hex('abc'));
  assert.equal(sha256Hex('abc').length, 64);
  assert.notEqual(sha256Hex('abc'), sha256Hex('abd'));
});

test('encryptSecret / decryptSecret round trip', () => {
  const secret = 'JBSWY3DPEHPK3PXP';
  const encrypted = encryptSecret(secret);
  assert.ok(Buffer.isBuffer(encrypted));
  assert.equal(decryptSecret(encrypted), secret);
});

test('recovery codes are unique, formatted and hashable', () => {
  const codes = generateRecoveryCodes(8);
  assert.equal(codes.length, 8);
  assert.equal(new Set(codes).size, 8);
  for (const code of codes) {
    assert.match(code, /^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
  }
  const hash = hashRecoveryCode(codes[0]);
  assert.equal(hash, hashRecoveryCode(codes[0]));
  assert.notEqual(hash, hashRecoveryCode(codes[1]));
});

test('safeEqual compares strings safely', () => {
  assert.equal(safeEqual('abc', 'abc'), true);
  assert.equal(safeEqual('abc', 'abd'), false);
  assert.equal(safeEqual('abc', 'abcd'), false);
});
