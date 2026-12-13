import rateLimit from 'express-rate-limit';
import { config } from '../config/env.js';
import { errors } from '../utils/errors.js';

function makeLimiter({ windowMs, limit }) {
  if (config.rateLimitDisabled) {
    return (req, res, next) => next();
  }
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (req, res, next) => next(errors.rateLimited())
  });
}

export const loginLimiter = makeLimiter({ windowMs: 15 * 60 * 1000, limit: 20 });
export const registerLimiter = makeLimiter({ windowMs: 60 * 60 * 1000, limit: 20 });
export const adminLoginLimiter = makeLimiter({ windowMs: 15 * 60 * 1000, limit: 30 });
export const uploadLimiter = makeLimiter({ windowMs: 60 * 60 * 1000, limit: 30 });
export const postLimiter = makeLimiter({ windowMs: 60 * 60 * 1000, limit: 30 });
export const downloadLimiter = makeLimiter({ windowMs: 60 * 60 * 1000, limit: 300 });
