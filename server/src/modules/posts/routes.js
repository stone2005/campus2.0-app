import express from 'express';
import { z } from 'zod';
import { query, queryOne, withTransaction } from '../../db/pool.js';
import { asyncHandler, errors } from '../../utils/errors.js';
import { AppError } from '../../utils/errors.js';
import { validateBody } from '../../middleware/validate.js';
import { requireActiveSchool, requireSchool } from '../../middleware/auth.js';
import { buildMeta, parsePagination } from '../../utils/pagination.js';
import { formatPost } from '../../utils/serializers.js';
import { writeAudit } from '../audit/service.js';

const SECTION_VALUES = ['second_hand', 'lost_found', 'study', 'club'];

const postSchema = z.object({
  section: z.enum(SECTION_VALUES),
  title: z.string().trim().min(2, '标题至少 2 个字').max(60),
  body: z.string().trim().min(1, '请填写正文').max(2000)
});

const deleteSchema = z.object({
  reason: z.string().trim().min(1, '请填写删除原因').max(200)
});

export const userPostsRouter = express.Router();
export const adminPostsRouter = express.Router();

userPostsRouter.get('/', asyncHandler(async (req, res) => {
  const { page, pageSize, offset } = parsePagination(req.query);
  const params = [req.user.school_id];
  let where = "WHERE p.school_id = ? AND p.status = 'published'";
  if (SECTION_VALUES.includes(req.query.section)) {
    where += ' AND p.section = ?';
    params.push(req.query.section);
  }
  const totalRow = await queryOne(`SELECT COUNT(*) AS total FROM posts p ${where}`, params);
  const rows = await query(
    `SELECT p.*, u.nickname AS author_nickname
     FROM posts p JOIN users u ON u.id = p.author_id
     ${where}
     ORDER BY p.created_at DESC, p.id DESC
     LIMIT ? OFFSET ?`,
    [...params, pageSize, offset]
  );
  res.json({ data: rows.map(formatPost), meta: buildMeta(totalRow.total, page, pageSize) });
}));

userPostsRouter.post('/', validateBody(postSchema), asyncHandler(async (req, res) => {
  const result = await query(
    `INSERT INTO posts (school_id, section, title, body, author_id)
     VALUES (?, ?, ?, ?, ?)`,
    [req.user.school_id, req.body.section, req.body.title, req.body.body, req.user.id]
  );
  const row = await queryOne(
    `SELECT p.*, u.nickname AS author_nickname
     FROM posts p JOIN users u ON u.id = p.author_id
     WHERE p.id = ?`,
    [result.insertId]
  );
  res.status(201).json({ data: formatPost(row) });
}));

adminPostsRouter.get('/posts', requireSchool, asyncHandler(async (req, res) => {
  const { page, pageSize, offset } = parsePagination(req.query);
  const params = [req.currentSchool.id];
  let where = 'WHERE p.school_id = ?';
  if (SECTION_VALUES.includes(req.query.section)) {
    where += ' AND p.section = ?';
    params.push(req.query.section);
  }
  if (['published', 'deleted'].includes(req.query.status)) {
    where += ' AND p.status = ?';
    params.push(req.query.status);
  }
  const totalRow = await queryOne(`SELECT COUNT(*) AS total FROM posts p ${where}`, params);
  const rows = await query(
    `SELECT p.*, u.nickname AS author_nickname
     FROM posts p JOIN users u ON u.id = p.author_id
     ${where}
     ORDER BY p.created_at DESC, p.id DESC
     LIMIT ? OFFSET ?`,
    [...params, pageSize, offset]
  );
  res.json({ data: rows.map(formatPost), meta: buildMeta(totalRow.total, page, pageSize) });
}));

adminPostsRouter.get('/posts/:id', requireSchool, asyncHandler(async (req, res) => {
  const row = await queryOne(
    `SELECT p.*, u.nickname AS author_nickname
     FROM posts p JOIN users u ON u.id = p.author_id
     WHERE p.id = ? AND p.school_id = ?`,
    [req.params.id, req.currentSchool.id]
  );
  if (!row) throw errors.notFound();
  res.json({ data: formatPost(row) });
}));

adminPostsRouter.post('/posts/:id/delete', requireActiveSchool, validateBody(deleteSchema), asyncHandler(async (req, res) => {
  await withTransaction(async (connection) => {
    const [rows] = await connection.execute(
      'SELECT * FROM posts WHERE id = ? AND school_id = ? FOR UPDATE',
      [req.params.id, req.currentSchool.id]
    );
    const post = rows[0];
    if (!post) throw errors.notFound();
    if (post.status === 'deleted') throw new AppError(409, 'CONFLICT', '帖子已删除');
    await connection.execute(
      `UPDATE posts SET status = 'deleted', deleted_by = ?, delete_reason = ?,
         deleted_at = UTC_TIMESTAMP(3) WHERE id = ?`,
      [req.admin.id, req.body.reason, post.id]
    );
    await writeAudit(connection, {
      adminId: req.admin.id,
      schoolId: req.currentSchool.id,
      action: 'post.delete',
      targetType: 'post',
      targetId: post.id,
      detail: { title: post.title, reason: req.body.reason },
      ip: req.ip
    });
  });
  res.status(204).end();
}));
