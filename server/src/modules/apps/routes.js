import express from 'express';
import multer from 'multer';
import { z } from 'zod';
import { query, queryOne, withTransaction } from '../../db/pool.js';
import { asyncHandler, errors } from '../../utils/errors.js';
import { AppError } from '../../utils/errors.js';
import { validateBody } from '../../middleware/validate.js';
import { requireActiveSchool, requireSchool } from '../../middleware/auth.js';
import { buildMeta, parsePagination } from '../../utils/pagination.js';
import { formatApp } from '../../utils/serializers.js';
import { getFile, saveUploadedFile, sendStoredFile } from '../files/service.js';
import { writeAudit } from '../audit/service.js';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 21 * 1024 * 1024 }
});

const appSchema = z.object({
  name: z.string().trim().min(2, '应用名称至少 2 个字').max(40),
  tags: z.array(z.string().trim().min(1).max(20)).min(1, '至少一个标签').max(10),
  description: z.string().trim().min(1, '请填写描述').max(500),
  downloadUrl: z.string().trim().url('下载地址不合法').refine(
    (value) => /^https?:\/\//i.test(value),
    '下载地址必须是 http/https'
  )
});

export const userAppsRouter = express.Router();
export const adminAppsRouter = express.Router();

function parseTags(value) {
  if (Array.isArray(value)) return value;
  if (typeof value !== 'string') return [];
  try {
    const parsed = JSON.parse(value);
    if (Array.isArray(parsed)) return parsed;
  } catch {
    // fall through to comma split
  }
  return value.split(/[,，、]/).map((item) => item.trim()).filter(Boolean);
}

userAppsRouter.get('/', asyncHandler(async (req, res) => {
  const { page, pageSize, offset } = parsePagination(req.query);
  const category = String(req.query.category || '').trim();
  const params = [req.user.school_id];
  let where = "WHERE school_id = ? AND status = 'active'";
  if (category) {
    where += ' AND JSON_CONTAINS(tags, JSON_QUOTE(?))';
    params.push(category);
  }
  const totalRow = await queryOne(`SELECT COUNT(*) AS total FROM apps ${where}`, params);
  const rows = await query(
    `SELECT * FROM apps ${where}
     ORDER BY created_at DESC, id DESC
     LIMIT ? OFFSET ?`,
    [...params, pageSize, offset]
  );
  res.json({ data: rows.map(formatApp), meta: buildMeta(totalRow.total, page, pageSize) });
}));

userAppsRouter.get('/:id/icon', asyncHandler(async (req, res) => {
  const app = await queryOne(
    "SELECT * FROM apps WHERE id = ? AND school_id = ? AND status = 'active'",
    [req.params.id, req.user.school_id]
  );
  if (!app || !app.icon_file_id) throw errors.notFound();
  const file = await getFile(null, app.icon_file_id);
  if (!file) throw errors.notFound();
  sendStoredFile(res, file, { inline: true });
}));

userAppsRouter.get('/:id/download', asyncHandler(async (req, res) => {
  const app = await queryOne(
    "SELECT * FROM apps WHERE id = ? AND school_id = ? AND status = 'active'",
    [req.params.id, req.user.school_id]
  );
  if (!app) throw errors.notFound();
  await query('UPDATE apps SET download_count = download_count + 1 WHERE id = ?', [app.id]);
  res.redirect(302, app.download_url);
}));

adminAppsRouter.get('/apps', requireSchool, asyncHandler(async (req, res) => {
  const { page, pageSize, offset } = parsePagination(req.query);
  const status = ['active', 'deleted'].includes(req.query.status) ? req.query.status : null;
  const params = [req.currentSchool.id];
  let where = 'WHERE school_id = ?';
  if (status) {
    where += ' AND status = ?';
    params.push(status);
  }
  const totalRow = await queryOne(`SELECT COUNT(*) AS total FROM apps ${where}`, params);
  const rows = await query(
    `SELECT * FROM apps ${where}
     ORDER BY created_at DESC, id DESC
     LIMIT ? OFFSET ?`,
    [...params, pageSize, offset]
  );
  res.json({ data: rows.map(formatApp), meta: buildMeta(totalRow.total, page, pageSize) });
}));

adminAppsRouter.post('/apps', requireActiveSchool, upload.single('icon'), asyncHandler(async (req, res) => {
  const parsed = appSchema.parse({
    name: req.body.name,
    tags: parseTags(req.body.tags),
    description: req.body.description,
    downloadUrl: req.body.downloadUrl
  });

  const app = await withTransaction(async (connection) => {
    let iconFileId = null;
    if (req.file) {
      const saved = await saveUploadedFile(connection, {
        buffer: req.file.buffer,
        originalName: req.file.originalname,
        purpose: 'app_icon',
        schoolId: req.currentSchool.id,
        adminId: req.admin.id
      });
      iconFileId = saved.id;
    }
    const [result] = await connection.execute(
      `INSERT INTO apps
        (school_id, name, tags, description, icon_file_id, download_url, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        req.currentSchool.id,
        parsed.name,
        JSON.stringify(parsed.tags),
        parsed.description,
        iconFileId,
        parsed.downloadUrl,
        req.admin.id
      ]
    );
    await writeAudit(connection, {
      adminId: req.admin.id,
      schoolId: req.currentSchool.id,
      action: 'app.create',
      targetType: 'app',
      targetId: result.insertId,
      detail: { name: parsed.name, tags: parsed.tags },
      ip: req.ip
    });
    const [rows] = await connection.execute('SELECT * FROM apps WHERE id = ?', [result.insertId]);
    return rows[0];
  });

  res.status(201).json({ data: formatApp(app) });
}));

adminAppsRouter.delete('/apps/:id', requireActiveSchool, asyncHandler(async (req, res) => {
  await withTransaction(async (connection) => {
    const [rows] = await connection.execute(
      'SELECT * FROM apps WHERE id = ? AND school_id = ? FOR UPDATE',
      [req.params.id, req.currentSchool.id]
    );
    const app = rows[0];
    if (!app) throw errors.notFound();
    if (app.status !== 'active') throw new AppError(409, 'CONFLICT', '应用已删除');
    await connection.execute(
      "UPDATE apps SET status = 'deleted', deleted_at = UTC_TIMESTAMP(3) WHERE id = ?",
      [app.id]
    );
    await writeAudit(connection, {
      adminId: req.admin.id,
      schoolId: req.currentSchool.id,
      action: 'app.delete',
      targetType: 'app',
      targetId: app.id,
      detail: { name: app.name },
      ip: req.ip
    });
  });
  res.status(204).end();
}));

adminAppsRouter.get('/apps/:id/icon', requireSchool, asyncHandler(async (req, res) => {
  const app = await queryOne(
    'SELECT * FROM apps WHERE id = ? AND school_id = ?',
    [req.params.id, req.currentSchool.id]
  );
  if (!app || !app.icon_file_id) throw errors.notFound();
  const file = await getFile(null, app.icon_file_id);
  if (!file) throw errors.notFound();
  sendStoredFile(res, file, { inline: true });
}));
