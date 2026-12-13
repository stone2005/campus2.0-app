import express from 'express';
import { query, queryOne } from '../../db/pool.js';
import { asyncHandler } from '../../utils/errors.js';
import { requireSchool } from '../../middleware/auth.js';
import { formatExam, formatUser } from '../../utils/serializers.js';

const router = express.Router();

router.get('/dashboard', requireSchool, asyncHandler(async (req, res) => {
  const schoolId = req.currentSchool.id;

  const [pendingRegistrations, userCount, appCount, approvedExamCount, pendingExamCount, postCount] = await Promise.all([
    queryOne("SELECT COUNT(*) AS total FROM users WHERE school_id = ? AND status = 'pending'", [schoolId]),
    queryOne('SELECT COUNT(*) AS total FROM users WHERE school_id = ?', [schoolId]),
    queryOne("SELECT COUNT(*) AS total FROM apps WHERE school_id = ? AND status = 'active'", [schoolId]),
    queryOne("SELECT COUNT(*) AS total FROM exams WHERE school_id = ? AND status = 'approved'", [schoolId]),
    queryOne("SELECT COUNT(*) AS total FROM exams WHERE school_id = ? AND status = 'pending'", [schoolId]),
    queryOne("SELECT COUNT(*) AS total FROM posts WHERE school_id = ? AND status = 'published'", [schoolId])
  ]);

  const latestRegistrations = await query(
    `SELECT u.*, s.name AS school_name
     FROM users u JOIN schools s ON s.id = u.school_id
     WHERE u.school_id = ? AND u.status = 'pending'
     ORDER BY u.submitted_at DESC, u.id DESC
     LIMIT 5`,
    [schoolId]
  );

  const latestExams = await query(
    `SELECT e.*, f.mime_type AS file_mime_type, u.nickname AS uploader_nickname
     FROM exams e
     JOIN files f ON f.id = e.file_id
     JOIN users u ON u.id = e.uploader_id
     WHERE e.school_id = ? AND e.status = 'pending'
     ORDER BY e.created_at DESC, e.id DESC
     LIMIT 5`,
    [schoolId]
  );

  res.json({
    data: {
      school: {
        id: String(req.currentSchool.id),
        name: req.currentSchool.name,
        code: req.currentSchool.code,
        status: req.currentSchool.status
      },
      kpis: {
        pendingRegistrations: Number(pendingRegistrations.total || 0),
        users: Number(userCount.total || 0),
        apps: Number(appCount.total || 0),
        approvedExams: Number(approvedExamCount.total || 0),
        pendingExams: Number(pendingExamCount.total || 0),
        posts: Number(postCount.total || 0)
      },
      latestRegistrations: latestRegistrations.map(formatUser),
      latestExams: latestExams.map(formatExam)
    }
  });
}));

export default router;
