import express from 'express';
import { z } from 'zod';
import { query, queryOne } from '../../db/pool.js';
import { asyncHandler, errors } from '../../utils/errors.js';
import { AppError } from '../../utils/errors.js';
import { validateBody } from '../../middleware/validate.js';
import { formatExam, formatPost, formatUser } from '../../utils/serializers.js';
import { buildMeta, parsePagination } from '../../utils/pagination.js';

const router = express.Router();

const profileSchema = z.object({
  nickname: z.string().trim().min(2, '昵称至少 2 个字符').max(16, '昵称最多 16 个字符').optional(),
  college: z.string().trim().max(100).optional(),
  bio: z.string().trim().max(255).optional()
});

router.get('/', asyncHandler(async (req, res) => {
  const stats = await queryOne(
    `SELECT
       (SELECT COUNT(*) FROM exams WHERE uploader_id = ? AND school_id = ?) AS upload_count,
       (SELECT COUNT(*) FROM posts WHERE author_id = ? AND school_id = ? AND status = 'published') AS post_count`,
    [req.user.id, req.user.school_id, req.user.id, req.user.school_id]
  );
  res.json({
    data: {
      user: formatUser(req.user),
      stats: {
        uploadCount: Number(stats.upload_count || 0),
        postCount: Number(stats.post_count || 0)
      }
    }
  });
}));

router.patch('/', validateBody(profileSchema), asyncHandler(async (req, res) => {
  const updates = [];
  const params = [];

  if (req.body.nickname && req.body.nickname !== req.user.nickname) {
    const owner = await queryOne(
      'SELECT id FROM users WHERE school_id = ? AND nickname_key = ? AND id <> ?',
      [req.user.school_id, req.body.nickname, req.user.id]
    );
    if (owner) throw new AppError(409, 'NICKNAME_TAKEN', '该昵称已在本校使用');
    updates.push('nickname = ?');
    params.push(req.body.nickname);
  }
  if (req.body.college !== undefined) {
    updates.push('college = ?');
    params.push(req.body.college || null);
  }
  if (req.body.bio !== undefined) {
    updates.push('bio = ?');
    params.push(req.body.bio || null);
  }

  if (updates.length) {
    params.push(req.user.id);
    await query(`UPDATE users SET ${updates.join(', ')} WHERE id = ?`, params);
  }

  const fresh = await queryOne(
    `SELECT u.*, s.name AS school_name
     FROM users u JOIN schools s ON s.id = u.school_id
     WHERE u.id = ?`,
    [req.user.id]
  );
  res.json({ data: { user: formatUser(fresh) } });
}));

router.get('/exams', asyncHandler(async (req, res) => {
  const { page, pageSize, offset } = parsePagination(req.query);
  const totalRow = await queryOne(
    'SELECT COUNT(*) AS total FROM exams WHERE uploader_id = ? AND school_id = ?',
    [req.user.id, req.user.school_id]
  );
  const rows = await query(
    `SELECT e.*, f.mime_type AS file_mime_type, u.nickname AS uploader_nickname
     FROM exams e
     JOIN files f ON f.id = e.file_id
     JOIN users u ON u.id = e.uploader_id
     WHERE e.uploader_id = ? AND e.school_id = ?
     ORDER BY e.created_at DESC, e.id DESC
     LIMIT ? OFFSET ?`,
    [req.user.id, req.user.school_id, pageSize, offset]
  );
  res.json({ data: rows.map(formatExam), meta: buildMeta(totalRow.total, page, pageSize) });
}));

router.get('/posts', asyncHandler(async (req, res) => {
  const { page, pageSize, offset } = parsePagination(req.query);
  const totalRow = await queryOne(
    "SELECT COUNT(*) AS total FROM posts WHERE author_id = ? AND school_id = ? AND status = 'published'",
    [req.user.id, req.user.school_id]
  );
  const rows = await query(
    `SELECT p.*, u.nickname AS author_nickname
     FROM posts p JOIN users u ON u.id = p.author_id
     WHERE p.author_id = ? AND p.school_id = ? AND p.status = 'published'
     ORDER BY p.created_at DESC, p.id DESC
     LIMIT ? OFFSET ?`,
    [req.user.id, req.user.school_id, pageSize, offset]
  );
  res.json({ data: rows.map(formatPost), meta: buildMeta(totalRow.total, page, pageSize) });
}));

export default router;
