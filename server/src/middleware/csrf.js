import { config } from '../config/env.js';
import { errors } from '../utils/errors.js';
import { randomToken, safeEqual } from '../utils/crypto.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

function cookieOptions() {
  return {
    httpOnly: false,
    sameSite: 'lax',
    secure: config.isProd,
    path: '/',
    maxAge: 2 * 60 * 60 * 1000
  };
}

export function issueCsrf(req, res) {
  let token = req.cookies?.[config.session.csrfCookieName];
  if (!token) {
    token = randomToken(24);
    res.cookie(config.session.csrfCookieName, token, cookieOptions());
  }
  res.json({ data: { csrfToken: token } });
}

export function csrfProtection(req, res, next) {
  if (SAFE_METHODS.has(req.method)) return next();
  const cookieToken = req.cookies?.[config.session.csrfCookieName];
  const headerToken = req.get('x-csrf-token');
  if (!cookieToken || !headerToken || !safeEqual(cookieToken, headerToken)) {
    return next(errors.csrf());
  }
  next();
}
