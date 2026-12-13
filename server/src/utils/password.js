import argon2 from 'argon2';

const options = {
  type: argon2.argon2id,
  memoryCost: 65536,
  timeCost: 3,
  parallelism: 1
};

export function hashPassword(password) {
  return argon2.hash(password, options);
}

export function verifyPassword(hash, password) {
  return argon2.verify(hash, password);
}

export function validateUserPassword(password) {
  return typeof password === 'string' && password.length >= 8 && password.length <= 20
    && /[A-Za-z]/.test(password) && /\d/.test(password);
}

export function validateAdminPassword(password) {
  return typeof password === 'string' && password.length >= 12 && password.length <= 32
    && /[A-Za-z]/.test(password) && /\d/.test(password);
}
