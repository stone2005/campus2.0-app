import test from 'node:test';
import assert from 'node:assert/strict';
import {
  hashPassword,
  verifyPassword,
  validateUserPassword,
  validateAdminPassword
} from '../../src/utils/password.js';

test('hashPassword / verifyPassword', async () => {
  const hash = await hashPassword('Student123');
  assert.notEqual(hash, 'Student123');
  assert.equal(await verifyPassword(hash, 'Student123'), true);
  assert.equal(await verifyPassword(hash, 'wrong-password'), false);
});

test('validateUserPassword', () => {
  assert.equal(validateUserPassword('Student123'), true);
  assert.equal(validateUserPassword('short1'), false);
  assert.equal(validateUserPassword('abcdefgh'), false);
  assert.equal(validateUserPassword('12345678'), false);
});

test('validateAdminPassword', () => {
  assert.equal(validateAdminPassword('AdminCampus2026'), true);
  assert.equal(validateAdminPassword('short123'), false);
  assert.equal(validateAdminPassword('abcdefghijkl'), false);
});
