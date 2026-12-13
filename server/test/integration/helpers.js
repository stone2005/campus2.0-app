import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import mysql from 'mysql2/promise';
import argon2 from 'argon2';
import { authenticator } from 'otplib';
import { config } from '../../src/config/env.js';

const TABLES = [
  'audit_logs',
  'password_reset_tokens',
  'admin_recovery_codes',
  'user_sessions',
  'admin_sessions',
  'exams',
  'apps',
  'posts',
  'files',
  'users',
  'school_email_domains',
  'schools',
  'admin_users',
  'schema_migrations'
];

export async function resetDatabase() {
  const connection = await mysql.createConnection({
    host: config.db.host,
    port: config.db.port,
    user: config.db.user,
    password: config.db.password,
    database: config.db.database,
    multipleStatements: true
  });
  try {
    await connection.query('SET FOREIGN_KEY_CHECKS = 0');
    for (const table of TABLES) {
      await connection.query(`DROP TABLE IF EXISTS ${table}`);
    }
    await connection.query('SET FOREIGN_KEY_CHECKS = 1');

    const schema = await fs.readFile(path.join(config.serverRoot, 'migrations/001_schema.sql'), 'utf8');
    const seed = await fs.readFile(path.join(config.serverRoot, 'migrations/002_seed_schools.sql'), 'utf8');
    await connection.query(schema);
    await connection.query(seed);
    await connection.query(`
      INSERT IGNORE INTO school_email_domains (school_id, domain)
      SELECT id, 'mail.scut.edu.cn' FROM schools WHERE code = 'SCUT'
    `);
    await connection.query(`
      INSERT IGNORE INTO school_email_domains (school_id, domain)
      SELECT id, 'stu.hit.edu.cn' FROM schools WHERE code = 'HITSZ'
    `);
  } finally {
    await connection.end();
  }
  await fs.mkdir(config.uploadDir, { recursive: true });
}

export async function seedAdmin({ username = 'admin', password = 'AdminCampus2026' } = {}) {
  const connection = await mysql.createConnection({
    host: config.db.host,
    port: config.db.port,
    user: config.db.user,
    password: config.db.password,
    database: config.db.database
  });
  try {
    const passwordHash = await argon2.hash(password);
    await connection.execute(
      `INSERT INTO admin_users
        (username, display_name, password_hash, totp_enabled, must_change_password, status)
       VALUES (?, '平台管理员', ?, 0, 1, 'pending_bind')`,
      [username, passwordHash]
    );
    const [rows] = await connection.execute('SELECT id FROM admin_users WHERE username = ?', [username]);
    return { id: rows[0].id, username, password };
  } finally {
    await connection.end();
  }
}

export async function createUser({
  schoolId = 1,
  studentId = '23331000',
  email = 'alice@mail.sysu.edu.cn',
  nickname = '乐乐',
  status = 'active',
  password = 'Student123',
  degree = 'bachelor',
  enrollYear = 2024
} = {}) {
  const connection = await mysql.createConnection({
    host: config.db.host,
    port: config.db.port,
    user: config.db.user,
    password: config.db.password,
    database: config.db.database
  });
  try {
    const passwordHash = await argon2.hash(password);
    const [result] = await connection.execute(
      `INSERT INTO users
        (school_id, student_id, email, nickname, status, password_hash, degree, enroll_year)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [schoolId, studentId, email, nickname, status, passwordHash, degree, enrollYear]
    );
    return { id: result.insertId, studentId, email, nickname, password, schoolId };
  } finally {
    await connection.end();
  }
}

export async function getCsrf(agent) {
  const response = await agent.get('/api/csrf');
  if (response.status !== 200) throw new Error(`csrf failed: ${response.status}`);
  return response.body.data.csrfToken;
}

export async function registerUser(agent, csrf, overrides = {}) {
  return agent
    .post('/api/auth/register')
    .set('X-CSRF-Token', csrf)
    .send({
      schoolId: 1,
      degree: 'bachelor',
      enrollYear: 2024,
      studentId: '23331000',
      email: 'alice@mail.sysu.edu.cn',
      nickname: '乐乐',
      password: 'Student123',
      confirmPassword: 'Student123',
      agreed: true,
      ...overrides
    });
}

export async function loginUser(agent, csrf, account, password = 'Student123') {
  return agent
    .post('/api/auth/login')
    .set('X-CSRF-Token', csrf)
    .send({ account, password, rememberMe: false });
}

export async function adminSetup(agent, csrf, password = 'AdminCampus2026') {
  const login = await agent
    .post('/api/admin/auth/login')
    .set('X-CSRF-Token', csrf)
    .send({ username: 'admin', password: 'AdminCampus2026' });
  if (login.status !== 200) throw new Error(`admin login failed: ${login.status} ${JSON.stringify(login.body)}`);
  if (login.body.data.stage !== 'setup_required') return { stage: login.body.data.stage };

  const setup = await agent
    .post('/api/admin/auth/setup')
    .set('X-CSRF-Token', csrf);
  if (setup.status !== 200) throw new Error(`admin setup failed: ${setup.status} ${JSON.stringify(setup.body)}`);
  const secret = setup.body.data.manualKey;
  const code = authenticator.generate(secret);

  const complete = await agent
    .post('/api/admin/auth/setup/complete')
    .set('X-CSRF-Token', csrf)
    .send({ code, newPassword: password, confirmPassword: password });
  if (complete.status !== 200) throw new Error(`admin setup complete failed: ${complete.status} ${JSON.stringify(complete.body)}`);

  return { stage: 'active', secret, recoveryCodes: complete.body.data.recoveryCodes, password };
}

export async function createAppForSchool({ schoolId, adminId, name = '测试应用', tags = ['学习'] }) {
  const connection = await mysql.createConnection({
    host: config.db.host,
    port: config.db.port,
    user: config.db.user,
    password: config.db.password,
    database: config.db.database
  });
  try {
    const [result] = await connection.execute(
      `INSERT INTO apps (school_id, name, tags, description, download_url, created_by)
       VALUES (?, ?, ?, '测试应用描述', 'https://example.com/app', ?)`,
      [schoolId, name, JSON.stringify(tags), adminId]
    );
    return result.insertId;
  } finally {
    await connection.end();
  }
}

export async function createExamForSchool({ schoolId, uploaderId, title = '高数期末', status = 'approved' }) {
  const storageKey = `${crypto.randomUUID()}.pdf`;
  const buffer = pdfBuffer();
  await fs.mkdir(config.uploadDir, { recursive: true });
  await fs.writeFile(path.join(config.uploadDir, storageKey), buffer);
  const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');

  const connection = await mysql.createConnection({
    host: config.db.host,
    port: config.db.port,
    user: config.db.user,
    password: config.db.password,
    database: config.db.database
  });
  try {
    const [fileResult] = await connection.execute(
      `INSERT INTO files
        (school_id, uploader_user_id, purpose, original_name, storage_key, mime_type, size_bytes, sha256)
       VALUES (?, ?, 'exam', 'test.pdf', ?, 'application/pdf', ?, ?)`,
      [schoolId, uploaderId, storageKey, buffer.length, sha256]
    );
    const [examResult] = await connection.execute(
      `INSERT INTO exams
        (school_id, title, subject, semester, exam_type, has_answer, file_id, uploader_id, status)
       VALUES (?, ?, '高等数学', '2025 秋', '期末', 1, ?, ?, ?)`,
      [schoolId, title, fileResult.insertId, uploaderId, status]
    );
    return examResult.insertId;
  } finally {
    await connection.end();
  }
}

export async function createPostForSchool({ schoolId, authorId, title = '测试帖子' }) {
  const connection = await mysql.createConnection({
    host: config.db.host,
    port: config.db.port,
    user: config.db.user,
    password: config.db.password,
    database: config.db.database
  });
  try {
    const [result] = await connection.execute(
      `INSERT INTO posts (school_id, section, title, body, author_id)
       VALUES (?, 'study', ?, '测试正文', ?)`,
      [schoolId, title, authorId]
    );
    return result.insertId;
  } finally {
    await connection.end();
  }
}

export async function setLastTotpStep(adminId, step) {
  const connection = await mysql.createConnection({
    host: config.db.host,
    port: config.db.port,
    user: config.db.user,
    password: config.db.password,
    database: config.db.database
  });
  try {
    await connection.execute('UPDATE admin_users SET last_totp_step = ? WHERE id = ?', [step, adminId]);
  } finally {
    await connection.end();
  }
}

export function pdfBuffer() {
  return Buffer.from(
    '%PDF-1.4\n' +
    '1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n' +
    '2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n' +
    '3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj\n' +
    'xref\n0 4\ntrailer<</Size 4/Root 1 0 R>>\nstartxref\n0\n%%EOF\n',
    'utf8'
  );
}
