import express from 'express';
import crypto from 'node:crypto';
import { z } from 'zod';
import { query, queryOne, withTransaction } from '../../db/pool.js';
import { asyncHandler, errors } from '../../utils/errors.js';
import { AppError } from '../../utils/errors.js';
import { validateBody } from '../../middleware/validate.js';
import { requireActiveSchool, requireSchool } from '../../middleware/auth.js';
import { formatUser } from '../../utils/serializers.js';
import { buildMeta, parsePagination } from '../../utils/pagination.js';
import { hashPassword } from '../../utils/password.js';
import { writeAudit } from '../audit/service.js';

const router = express.Router();

const reasonSchema = z.object({
  reason: z.string().trim().min(1, '请填写原因').max(200, '原因最多 200 字')
});

const changeSchoolSchema = z.object({
  schoolId: z.coerce.number().int().positive(),
  reason: z.string().trim().min(1, '请填写变更原因').max(200)
});

function statusFilter(value, allowed) {
  return allowed.includes(value) ? value : null;
}

function like(value) {
  return `%${String(value || '').replace(/[\\%_]/g, '\\$&')}%`;
}

function generateTempPassword() {
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
  const digits = '23456789';
  const chars = letters + digits;
  const values = [
    letters[crypto.randomInt(letters.length)],
    letters[crypto.randomInt(letters.length)],
    digits[crypto.randomInt(digits.length)],
    digits[crypto.randomInt(digits.length)]
  ];
  while (values.length < 12) values.push(chars[crypto.randomInt(chars.length)]);
  for (let i = values.length - 1; i > 0; i -= 1) {
    const j = crypto.randomInt(i + 1);
    [values[i], values[j]] = [values[j], values[i]];
  }
  return values.join('');
}

router.use(requireSchool);

router.get('/registrations', asyncHandler(async (req, res) => {
  const { page, pageSize, offset } = parsePagination(req.query);
  const status = statusFilter(req.query.status || 'pending', ['pending', 'active', 'rejected', 'disabled']);
  if (!status) throw new AppError(422, 'VALIDATION_ERROR', 'status 不合法');
  const keyword = String(req.query.keyword || '').trim();
  const params = [req.currentSchool.id, status];
  let where = 'WHERE u.school_id = ? AND u.status = ?';
  if (keyword) {
    where += ' AND (u.student_id LIKE ? OR u.email LIKE ? OR u.nickname LIKE ?)';
    params.push(like(keyword), like(keyword), like(keyword));
  }
  const totalRow = await queryOne(`SELECT COUNT(*) AS total FROM users u ${where}`, params);
  const rows = await query(
    `SELECT u.*, s.name AS school_name
     FROM users u JOIN schools s ON s.id = u.school_id
     ${where}
     ORDER BY u.submitted_at DESC, u.id DESC
     LIMIT ? OFFSET ?`,
    [...params, pageSize, offset]
  );
  res.json({ data: rows.map(formatUser), meta: buildMeta(totalRow.total, page, pageSize) });
}));

router.get('/registrations/:id', asyncHandler(async (req, res) => {
  const row = await queryOne(
    `SELECT u.*, s.name AS school_name
     FROM users u JOIN schools s ON s.id = u.school_id
     WHERE u.id = ? AND u.school_id = ?`,
    [req.params.id, req.currentSchool.id]
  );
  if (!row) throw errors.notFound();
  res.json({ data: formatUser(row) });
}));

router.post('/registrations/:id/approve', requireActiveSchool, asyncHandler(async (req, res) => {
  await withTransaction(async (connection) => {
    const [rows] = await connection.execute(
      'SELECT * FROM users WHERE id = ? AND school_id = ? FOR UPDATE',
      [req.params.id, req.currentSchool.id]
    );
    const user = rows[0];
    if (!user) throw errors.notFound();
    if (user.status !== 'pending') throw new AppError(409, 'CONFLICT', '该用户不在待审核状态');
    await connection.execute(
      `UPDATE users SET status = 'active', reviewed_by = ?, reviewed_at = UTC_TIMESTAMP(3),
         reject_reason = NULL
       WHERE id = ?`,
      [req.admin.id, user.id]
    );
    await writeAudit(connection, {
      adminId: req.admin.id,
      schoolId: req.currentSchool.id,
      action: 'registration.approve',
      targetType: 'user',
      targetId: user.id,
      detail: { nickname: user.nickname, studentId: user.student_id },
      ip: req.ip
    });
  });
  res.status(204).end();
}));

router.post('/registrations/:id/reject', requireActiveSchool, validateBody(reasonSchema), asyncHandler(async (req, res) => {
  await withTransaction(async (connection) => {
    const [rows] = await connection.execute(
      'SELECT * FROM users WHERE id = ? AND school_id = ? FOR UPDATE',
      [req.params.id, req.currentSchool.id]
    );
    const user = rows[0];
    if (!user) throw errors.notFound();
    if (user.status !== 'pending') throw new AppError(409, 'CONFLICT', '该用户不在待审核状态');
    await connection.execute(
      `UPDATE users SET status = 'rejected', reject_reason = ?, reviewed_by = ?,
         reviewed_at = UTC_TIMESTAMP(3)
       WHERE id = ?`,
      [req.body.reason, req.admin.id, user.id]
    );
    await writeAudit(connection, {
      adminId: req.admin.id,
      schoolId: req.currentSchool.id,
      action: 'registration.reject',
      targetType: 'user',
      targetId: user.id,
      detail: { nickname: user.nickname, studentId: user.student_id, reason: req.body.reason },
      ip: req.ip
    });
  });
  res.status(204).end();
}));

router.get('/users', asyncHandler(async (req, res) => {
  const { page, pageSize, offset } = parsePagination(req.query);
  const status = statusFilter(req.query.status, ['pending', 'active', 'rejected', 'disabled']);
  const keyword = String(req.query.keyword || '').trim();
  const params = [req.currentSchool.id];
  let where = 'WHERE u.school_id = ?';
  if (status) {
    where += ' AND u.status = ?';
    params.push(status);
  }
  if (keyword) {
    where += ' AND (u.student_id LIKE ? OR u.email LIKE ? OR u.nickname LIKE ?)';
    params.push(like(keyword), like(keyword), like(keyword));
  }
  const totalRow = await queryOne(`SELECT COUNT(*) AS total FROM users u ${where}`, params);
  const rows = await query(
    `SELECT u.*, s.name AS school_name
     FROM users u JOIN schools s ON s.id = u.school_id
     ${where}
     ORDER BY u.created_at DESC, u.id DESC
     LIMIT ? OFFSET ?`,
    [...params, pageSize, offset]
  );
  res.json({ data: rows.map(formatUser), meta: buildMeta(totalRow.total, page, pageSize) });
}));

router.get('/users/:id', asyncHandler(async (req, res) => {
  const row = await queryOne(
    `SELECT u.*, s.name AS school_name
     FROM users u JOIN schools s ON s.id = u.school_id
     WHERE u.id = ? AND u.school_id = ?`,
    [req.params.id, req.currentSchool.id]
  );
  if (!row) throw errors.notFound();
  res.json({ data: formatUser(row) });
}));

router.post('/users/:id/change-school', requireActiveSchool, validateBody(changeSchoolSchema), asyncHandler(async (req, res) => {
  const targetSchool = await queryOne('SELECT * FROM schools WHERE id = ?', [req.body.schoolId]);
  if (!targetSchool || targetSchool.status !== 'active') throw new AppError(422, 'VALIDATION_ERROR', '目标学校不存在或未启用');

  await withTransaction(async (connection) => {
    const [rows] = await connection.execute(
      'SELECT * FROM users WHERE id = ? AND school_id = ? FOR UPDATE',
      [req.params.id, req.currentSchool.id]
    );
    const user = rows[0];
    if (!user) throw errors.notFound();
    if (String(user.school_id) === String(targetSchool.id)) {
      throw new AppError(422, 'VALIDATION_ERROR', '目标学校与当前学校相同');
    }
    await connection.execute('UPDATE users SET school_id = ? WHERE id = ?', [targetSchool.id, user.id]);
    await connection.execute('DELETE FROM user_sessions WHERE user_id = ?', [user.id]);
    await writeAudit(connection, {
      adminId: req.admin.id,
      schoolId: req.currentSchool.id,
      action: 'user.change_school',
      targetType: 'user',
      targetId: user.id,
      detail: { fromSchoolId: req.currentSchool.id, toSchoolId: targetSchool.id, reason: req.body.reason },
      ip: req.ip
    });
  });
  res.json({ data: { userId: String(req.params.id), schoolId: String(req.body.schoolId), sessionsRevoked: true } });
}));

router.post('/users/:id/reset-password', requireActiveSchool, asyncHandler(async (req, res) => {
  const tempPassword = generateTempPassword();
  const passwordHash = await hashPassword(tempPassword);
  await withTransaction(async (connection) => {
    const [rows] = await connection.execute(
      'SELECT * FROM users WHERE id = ? AND school_id = ? FOR UPDATE',
      [req.params.id, req.currentSchool.id]
    );
    const user = rows[0];
    if (!user) throw errors.notFound();
    await connection.execute(
      `UPDATE users SET password_hash = ?, must_change_password = 1,
         temp_password_expires_at = DATE_ADD(UTC_TIMESTAMP(3), INTERVAL 24 HOUR)
       WHERE id = ?`,
      [passwordHash, user.id]
    );
    await connection.execute('DELETE FROM user_sessions WHERE user_id = ?', [user.id]);
    await writeAudit(connection, {
      adminId: req.admin.id,
      schoolId: req.currentSchool.id,
      action: 'user.reset_password',
      targetType: 'user',
      targetId: user.id,
      ip: req.ip
    });
  });
  res.json({ data: { tempPassword, expiresInHours: 24 } });
}));

router.post('/users/:id/disable', requireActiveSchool, asyncHandler(async (req, res) => {
  await withTransaction(async (connection) => {
    const [rows] = await connection.execute(
      'SELECT * FROM users WHERE id = ? AND school_id = ? FOR UPDATE',
      [req.params.id, req.currentSchool.id]
    );
    const user = rows[0];
    if (!user) throw errors.notFound();
    if (user.status !== 'active') throw new AppError(409, 'CONFLICT', '只有 active 用户可以停用');
    await connection.execute("UPDATE users SET status = 'disabled' WHERE id = ?", [user.id]);
    await connection.execute('DELETE FROM user_sessions WHERE user_id = ?', [user.id]);
    await writeAudit(connection, {
      adminId: req.admin.id,
      schoolId: req.currentSchool.id,
      action: 'user.disable',
      targetType: 'user',
      targetId: user.id,
      ip: req.ip
    });
  });
  res.status(204).end();
}));

router.post('/users/:id/enable', requireActiveSchool, asyncHandler(async (req, res) => {
  await withTransaction(async (connection) => {
    const [rows] = await connection.execute(
      'SELECT * FROM users WHERE id = ? AND school_id = ? FOR UPDATE',
      [req.params.id, req.currentSchool.id]
    );
    const user = rows[0];
    if (!user) throw errors.notFound();
    if (user.status !== 'disabled') throw new AppError(409, 'CONFLICT', '只有 disabled 用户可以启用');
    await connection.execute("UPDATE users SET status = 'active' WHERE id = ?", [user.id]);
    await writeAudit(connection, {
      adminId: req.admin.id,
      schoolId: req.currentSchool.id,
      action: 'user.enable',
      targetType: 'user',
      targetId: user.id,
      ip: req.ip
    });
  });
  res.status(204).end();
}));

export default router;
