import express from 'express';
import { query } from '../../db/pool.js';
import { asyncHandler } from '../../utils/errors.js';
import { formatApp, formatExam, formatPost } from '../../utils/serializers.js';

const router = express.Router();

router.get('/', asyncHandler(async (req, res) => {
  const schoolId = req.user.school_id;

  const [apps, exams, posts] = await Promise.all([
    query(
      `SELECT * FROM apps
       WHERE school_id = ? AND status = 'active'
       ORDER BY created_at DESC, id DESC LIMIT 3`,
      [schoolId]
    ),
    query(
      `SELECT e.*, f.mime_type AS file_mime_type, u.nickname AS uploader_nickname
       FROM exams e
       JOIN files f ON f.id = e.file_id
       JOIN users u ON u.id = e.uploader_id
       WHERE e.school_id = ? AND e.status = 'approved'
       ORDER BY e.created_at DESC, e.id DESC LIMIT 3`,
      [schoolId]
    ),
    query(
      `SELECT p.*, u.nickname AS author_nickname
       FROM posts p JOIN users u ON u.id = p.author_id
       WHERE p.school_id = ? AND p.status = 'published'
       ORDER BY p.created_at DESC, p.id DESC LIMIT 3`,
      [schoolId]
    )
  ]);

  res.json({
    data: {
      school: {
        id: String(req.user.school_id),
        name: req.user.school_name
      },
      apps: apps.map(formatApp),
      exams: exams.map(formatExam),
      posts: posts.map(formatPost)
    }
  });
}));

export default router;
