import express from 'express';
import { z } from 'zod';
import { query, queryOne, withTransaction } from '../../db/pool.js';
import { asyncHandler, errors } from '../../utils/errors.js';
import { AppError } from '../../utils/errors.js';
import { validateBody } from '../../middleware/validate.js';
import { requireActiveSchool, requireActiveAdmin, requireAdminStage } from '../../middleware/auth.js';
import { formatSchool } from '../../utils/serializers.js';
import { writeAudit } from '../audit/service.js';

export const publicSchoolsRouter = express.Router();
export const adminSchoolsRouter = express.Router();

function normalizeDomains(domains) {
  return [...new Set(domains.map((domain) => domain.trim().toLowerCase()))];
}

function validateDomains(domains) {
  const normalized = normalizeDomains(domains);
  for (const domain of normalized) {
    if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(domain)) {
      throw new AppError(422, 'VALIDATION_ERROR', `邮箱后缀不合法：${domain}`);
    }
  }
  return normalized;
}

const schoolSchema = z.object({
  name: z.string().trim().min(2, '学校名称至少 2 个字符').max(100),
  code: z.string().trim().regex(/^[A-Z0-9_]{2,32}$/, '学校编码需为大写字母/数字/下划线'),
  emailDomains: z.array(z.string().trim()).min(1, '至少配置一个邮箱后缀').max(10)
});

const updateSchoolSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  emailDomains: z.array(z.string().trim()).min(1).max(10).optional()
});

publicSchoolsRouter.get('/', asyncHandler(async (req, res) => {
  const rows = await query(
    `SELECT s.id, s.name, s.code, GROUP_CONCAT(d.domain ORDER BY d.domain) AS domains
     FROM schools s
     JOIN school_email_domains d ON d.school_id = s.id
     WHERE s.status = 'active'
     GROUP BY s.id, s.name, s.code
     ORDER BY s.id ASC`
  );
  res.json({
    data: rows.map((row) => ({
      id: String(row.id),
      name: row.name,
      code: row.code,
      emailDomains: String(row.domains || '').split(',').filter(Boolean)
    }))
  });
}));

adminSchoolsRouter.get('/schools', requireAdminStage, requireActiveAdmin, asyncHandler(async (req, res) => {
  const rows = await query(
    `SELECT s.*,
       GROUP_CONCAT(DISTINCT d.domain ORDER BY d.domain) AS domains,
       (SELECT COUNT(*) FROM users u WHERE u.school_id = s.id) AS user_count,
       (SELECT COUNT(*) FROM apps a WHERE a.school_id = s.id AND a.status = 'active') AS app_count,
       (SELECT COUNT(*) FROM exams e WHERE e.school_id = s.id) AS exam_count,
       (SELECT COUNT(*) FROM posts p WHERE p.school_id = s.id AND p.status = 'published') AS post_count
     FROM schools s
     LEFT JOIN school_email_domains d ON d.school_id = s.id
     GROUP BY s.id
     ORDER BY s.id ASC`
  );
  res.json({
    data: rows.map((row) => ({
      ...formatSchool(row),
      emailDomains: String(row.domains || '').split(',').filter(Boolean),
      counts: {
        users: Number(row.user_count || 0),
        apps: Number(row.app_count || 0),
        exams: Number(row.exam_count || 0),
        posts: Number(row.post_count || 0)
      }
    }))
  });
}));

adminSchoolsRouter.post('/schools', requireAdminStage, requireActiveAdmin, validateBody(schoolSchema), asyncHandler(async (req, res) => {
  const emailDomains = validateDomains(req.body.emailDomains);
  const schoolId = await withTransaction(async (connection) => {
    const [result] = await connection.execute(
      'INSERT INTO schools (name, code, status) VALUES (?, ?, \'active\')',
      [req.body.name.trim(), req.body.code.trim()]
    );
    const id = result.insertId;
    for (const domain of emailDomains) {
      await connection.execute(
        'INSERT INTO school_email_domains (school_id, domain) VALUES (?, ?)',
        [id, domain]
      );
    }
    await writeAudit(connection, {
      adminId: req.admin.id,
      schoolId: id,
      action: 'school.create',
      targetType: 'school',
      targetId: id,
      detail: { name: req.body.name, code: req.body.code, emailDomains },
      ip: req.ip
    });
    return id;
  });
  const school = await queryOne('SELECT * FROM schools WHERE id = ?', [schoolId]);
  res.status(201).json({ data: { ...formatSchool(school), emailDomains } });
}));

adminSchoolsRouter.patch('/schools/:id', requireAdminStage, requireActiveAdmin, validateBody(updateSchoolSchema), asyncHandler(async (req, res) => {
  const school = await queryOne('SELECT * FROM schools WHERE id = ?', [req.params.id]);
  if (!school) throw errors.notFound();
  const emailDomains = req.body.emailDomains ? validateDomains(req.body.emailDomains) : null;

  await withTransaction(async (connection) => {
    if (req.body.name) {
      await connection.execute('UPDATE schools SET name = ? WHERE id = ?', [req.body.name.trim(), school.id]);
    }
    if (emailDomains) {
      await connection.execute('DELETE FROM school_email_domains WHERE school_id = ?', [school.id]);
      for (const domain of emailDomains) {
        await connection.execute(
          'INSERT INTO school_email_domains (school_id, domain) VALUES (?, ?)',
          [school.id, domain]
        );
      }
    }
    await writeAudit(connection, {
      adminId: req.admin.id,
      schoolId: school.id,
      action: 'school.update',
      targetType: 'school',
      targetId: school.id,
      detail: { name: req.body.name ?? null, emailDomains },
      ip: req.ip
    });
  });

  const updated = await queryOne('SELECT * FROM schools WHERE id = ?', [school.id]);
  res.json({ data: formatSchool(updated) });
}));

adminSchoolsRouter.post('/schools/:id/disable', requireAdminStage, requireActiveAdmin, asyncHandler(async (req, res) => {
  const school = await queryOne('SELECT * FROM schools WHERE id = ?', [req.params.id]);
  if (!school) throw errors.notFound();
  await withTransaction(async (connection) => {
    await connection.execute("UPDATE schools SET status = 'disabled' WHERE id = ?", [school.id]);
    await connection.execute('DELETE FROM user_sessions WHERE user_id IN (SELECT id FROM users WHERE school_id = ?)', [school.id]);
    await writeAudit(connection, {
      adminId: req.admin.id,
      schoolId: school.id,
      action: 'school.disable',
      targetType: 'school',
      targetId: school.id,
      ip: req.ip
    });
  });
  res.status(204).end();
}));

adminSchoolsRouter.post('/schools/:id/enable', requireAdminStage, requireActiveAdmin, asyncHandler(async (req, res) => {
  const school = await queryOne('SELECT * FROM schools WHERE id = ?', [req.params.id]);
  if (!school) throw errors.notFound();
  await withTransaction(async (connection) => {
    await connection.execute("UPDATE schools SET status = 'active' WHERE id = ?", [school.id]);
    await writeAudit(connection, {
      adminId: req.admin.id,
      schoolId: school.id,
      action: 'school.enable',
      targetType: 'school',
      targetId: school.id,
      ip: req.ip
    });
  });
  res.status(204).end();
}));

adminSchoolsRouter.post('/context/school', requireAdminStage, requireActiveAdmin, asyncHandler(async (req, res) => {
  const schoolId = Number(req.body?.schoolId);
  if (!Number.isInteger(schoolId) || schoolId <= 0) {
    throw new AppError(422, 'VALIDATION_ERROR', 'schoolId 不合法');
  }
  const school = await queryOne('SELECT * FROM schools WHERE id = ?', [schoolId]);
  if (!school) throw errors.notFound('学校不存在');
  req.session.currentSchoolId = school.id;
  await new Promise((resolve, reject) => {
    req.session.save((error) => (error ? reject(error) : resolve()));
  });
  await withTransaction(async (connection) => {
    await writeAudit(connection, {
      adminId: req.admin.id,
      schoolId: school.id,
      action: 'admin.switch_school',
      targetType: 'school',
      targetId: school.id,
      ip: req.ip
    });
  });
  res.json({ data: { currentSchoolId: String(school.id), school: formatSchool(school) } });
}));
