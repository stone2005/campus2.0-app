import test from 'node:test';
import assert from 'node:assert/strict';
import { authenticator } from 'otplib';
import {
  currentTotpStep,
  generateTotpSecret,
  totpKeyUri,
  verifyTotp
} from '../../src/utils/totp.js';

test('TOTP secret, URI and verification', () => {
  const secret = generateTotpSecret();
  const uri = totpKeyUri('admin', secret);
  assert.match(uri, /^otpauth:\/\/totp\//);
  assert.match(uri, new RegExp(secret));

  const code = authenticator.generate(secret);
  assert.equal(verifyTotp(code, secret), true);
  assert.equal(verifyTotp('000000', secret), false);
  assert.equal(typeof currentTotpStep(), 'number');
});
