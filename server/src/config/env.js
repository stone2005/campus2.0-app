import dotenv from 'dotenv';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const serverRoot = path.resolve(__dirname, '../..');

// 本地使用 server/.env；生产把 .env 放在发布目录之外（server 的上一级）。
dotenv.config({ path: path.join(serverRoot, '.env') });
dotenv.config({ path: path.resolve(serverRoot, '../.env') });

const nodeEnv = process.env.NODE_ENV || 'development';
const isProd = nodeEnv === 'production';
const isTest = nodeEnv === 'test';

function required(name, fallback = '') {
  const value = process.env[name] ?? fallback;
  if (!value && isProd) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

const sessionSecret = required('SESSION_SECRET', 'dev-user-session-secret');
const adminSessionSecret = required('ADMIN_SESSION_SECRET', 'dev-admin-session-secret');
const totpKeyHex = required('TOTP_ENCRYPTION_KEY', '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef');

if (!/^[0-9a-fA-F]{64}$/.test(totpKeyHex)) {
  throw new Error('TOTP_ENCRYPTION_KEY must be 64 hex characters (32 bytes)');
}

export const config = {
  nodeEnv,
  isProd,
  isTest,
  port: Number(process.env.PORT || 3100),
  publicOrigin: process.env.PUBLIC_ORIGIN || 'http://localhost:8088',
  serverRoot,
  webDir: path.resolve(serverRoot, '../web'),
  uploadDir: path.resolve(serverRoot, process.env.UPLOAD_DIR || './uploads'),
  db: {
    host: process.env.DB_HOST || '127.0.0.1',
    port: Number(process.env.DB_PORT || 3308),
    database: process.env.DB_NAME || 'campus2',
    user: process.env.DB_USER || 'campus2',
    password: process.env.DB_PASSWORD || 'campus2_pass'
  },
  sessionSecret,
  adminSessionSecret,
  totpKey: Buffer.from(totpKeyHex, 'hex'),
  recoveryCodeSecret: crypto.createHash('sha256').update(`${sessionSecret}:recovery`).digest(),
  adminDefaultPassword: process.env.ADMIN_DEFAULT_PASSWORD || '',
  adminUsername: process.env.ADMIN_USERNAME || 'admin',
  adminDisplayName: process.env.ADMIN_DISPLAY_NAME || '平台管理员',
  useXAccel: String(process.env.USE_X_ACCEL || 'false') === 'true',
  rateLimitDisabled: String(process.env.RATE_LIMIT_DISABLED || '0') === '1',
  session: {
    userCookieName: 'campus_sid',
    adminCookieName: 'campus_admin_sid',
    csrfCookieName: 'campus_csrf',
    userMaxAgeMs: 7 * 24 * 60 * 60 * 1000,
    adminMaxAgeMs: 30 * 60 * 1000
  }
};
