import express from 'express';
import multer from 'multer';
import { z } from 'zod';
import { query, queryOne, withTransaction } from '../../db/pool.js';
import { asyncHandler, errors } from '../../utils/errors.js';
import { AppError } from '../../utils/errors.js';
import { validateBody } from '../../middleware/validate.js';
import { requireActiveSchool, requireSchool } from '../../middleware/auth.js';
import { buildMeta, parsePagination } from '../../utils/pagination.js';
import { formatExam } from '../../utils/serializers.js';
import { getFile, saveUploadedFile, sendStoredFile } from '../files/service.js';
import { writeAudit } from '../audit/service.js';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 21 * 1024 * 1024 }
});

const examSchema = z.object({
  title: z.string().trim().min(2, '真题名称至少 2 个字').max(60),
  subject: z.string().trim().min(1, '请填写科目').max(50),
  semester: z.string().trim().min(1, '请填写学期').max(20),
  examType: z.string().trim().min(1, '请填写考试类型').max(20),
  hasAnswer: z.union([z.boolean(), z.string()]).optional()
    .transform((value) => value === true || value === 'true' || value === '1')
});

const rejectSchema = z.object({
  reason: z.string().trim().min(1, '请填写审核意见').max(200, '原因最多 200 字')
});

export const userExamsRouter = express.Router();
export const adminExamsRouter = express.Router();

const EXAM_SELECT = `SELECT e.*, f.mime_type AS file_mime_type, u.nickname AS uploader_nickname
  FROM exams e
  JOIN files f ON f.id = e.file_id
  JOIN users u ON u.id = e.uploader_id`;

userExamsRouter.get('/', asyncHandler(async (req, res) => {
  const { page, pageSize, offset } = parsePagination(req.query);
  const params = [req.user.school_id, 'approved'];
  let where = 'WHERE e.school_id = ? AND e.status = ?';
  if (req.query.subject) {
    where += ' AND e.subject = ?';
    params.push(req.query.subject);
  }
  if (req.query.semester) {
    where += ' AND e.semester = ?';
    params.push(req.query.semester);
  }
  const totalRow = await queryOne(`SELECT COUNT(*) AS total FROM exams e ${where}`, params);
  const rows = await query(
    `${EXAM_SELECT} ${where}
     ORDER BY e.created_at DESC, e.id DESC
     LIMIT ? OFFSET ?`,
    [...params, pageSize, offset]
  );
  res.json({ data: rows.map(formatExam), meta: buildMeta(totalRow.total, page, pageSize) });
}));

userExamsRouter.get('/filters', asyncHandler(async (req, res) => {
  const subjects = await query(
    `SELECT subject AS value, COUNT(*) AS count
     FROM exams WHERE school_id = ? AND status = 'approved'
     GROUP BY subject ORDER BY subject`,
    [req.user.school_id]
  );
  const semesters = await query(
    `SELECT semester AS value, COUNT(*) AS count
     FROM exams WHERE school_id = ? AND status = 'approved'
     GROUP BY semester ORDER BY semester DESC`,
    [req.user.school_id]
  );
  res.json({
    data: {
      subjects: subjects.map((row) => ({ value: row.value, count: Number(row.count) })),
      semesters: semesters.map((row) => ({ value: row.value, count: Number(row.count) }))
    }
  });
}));

userExamsRouter.post('/', upload.single('file'), asyncHandler(async (req, res) => {
  if (!req.file) throw new AppError(422, 'VALIDATION_ERROR', '请选择真题文件', { fields: { file: '请选择文件' } });
  const parsed = examSchema.parse(req.body);

  const exam = await withTransaction(async (connection) => {
    const savedFile = await saveUploadedFile(connection, {
      buffer: req.file.buffer,
      originalName: req.file.originalname,
      purpose: 'exam',
      schoolId: req.user.school_id,
      userId: req.user.id
    });
    const [result] = await connection.execute(
      `INSERT INTO exams
        (school_id, title, subject, semester, exam_type, has_answer, file_id, uploader_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        req.user.school_id,
        parsed.title,
        parsed.subject,
        parsed.semester,
        parsed.examType,
        parsed.hasAnswer ? 1 : 0,
        savedFile.id,
        req.user.id
      ]
    );
    const [rows] = await connection.execute(`${EXAM_SELECT} WHERE e.id = ?`, [result.insertId]);
    return rows[0];
  });

  res.status(201).json({ data: formatExam(exam) });
}));

userExamsRouter.get('/:id/download', asyncHandler(async (req, res) => {
  const exam = await queryOne(
    `${EXAM_SELECT} WHERE e.id = ? AND e.school_id = ?`,
    [req.params.id, req.user.school_id]
  );
  if (!exam) throw errors.notFound();
  const isOwner = String(exam.uploader_id) === String(req.user.id);
  if (!isOwner && exam.status !== 'approved') throw errors.notFound();

  const file = await getFile(null, exam.file_id);
  if (!file) throw errors.notFound();
  await query('UPDATE exams SET download_count = download_count + 1 WHERE id = ?', [exam.id]);
  sendStoredFile(res, file, { inline: false });
}));

adminExamsRouter.get('/exams', requireSchool, asyncHandler(async (req, res) => {
  const { page, pageSize, offset } = parsePagination(req.query);
  const params = [req.currentSchool.id];
  let where = 'WHERE e.school_id = ?';
  if (['pending', 'approved', 'rejected'].includes(req.query.status)) {
    where += ' AND e.status = ?';
    params.push(req.query.status);
  }
  if (req.query.subject) {
    where += ' AND e.subject = ?';
    params.push(req.query.subject);
  }
  if (req.query.semester) {
    where += ' AND e.semester = ?';
    params.push(req.query.semester);
  }
  const totalRow = await queryOne(`SELECT COUNT(*) AS total FROM exams e ${where}`, params);
  const rows = await query(
    `${EXAM_SELECT} ${where}
     ORDER BY FIELD(e.status, 'pending', 'rejected', 'approved'), e.created_at DESC
     LIMIT ? OFFSET ?`,
    [...params, pageSize, offset]
  );
  res.json({ data: rows.map(formatExam), meta: buildMeta(totalRow.total, page, pageSize) });
}));

adminExamsRouter.get('/exams/:id', requireSchool, asyncHandler(async (req, res) => {
  const exam = await queryOne(
    `${EXAM_SELECT} WHERE e.id = ? AND e.school_id = ?`,
    [req.params.id, req.currentSchool.id]
  );
  if (!exam) throw errors.notFound();
  res.json({ data: formatExam(exam) });
}));

adminExamsRouter.get('/exams/:id/download', requireSchool, asyncHandler(async (req, res) => {
  const exam = await queryOne(
    `${EXAM_SELECT} WHERE e.id = ? AND e.school_id = ?`,
    [req.params.id, req.currentSchool.id]
  );
  if (!exam) throw errors.notFound();
  const file = await getFile(null, exam.file_id);
  if (!file) throw errors.notFound();
  sendStoredFile(res, file, { inline: false });
}));

adminExamsRouter.post('/exams/:id/approve', requireActiveSchool, asyncHandler(async (req, res) => {
  await withTransaction(async (connection) => {
    const [rows] = await connection.execute(
      'SELECT * FROM exams WHERE id = ? AND school_id = ? FOR UPDATE',
      [req.params.id, req.currentSchool.id]
    );
    const exam = rows[0];
    if (!exam) throw errors.notFound();
    if (!['pending', 'rejected'].includes(exam.status)) {
      throw new AppError(409, 'CONFLICT', '当前状态不能通过审核');
    }
    await connection.execute(
      `UPDATE exams SET status = 'approved', reviewer_id = ?, reviewed_at = UTC_TIMESTAMP(3),
         reject_reason = NULL WHERE id = ?`,
      [req.admin.id, exam.id]
    );
    await writeAudit(connection, {
      adminId: req.admin.id,
      schoolId: req.currentSchool.id,
      action: 'exam.approve',
      targetType: 'exam',
      targetId: exam.id,
      detail: { title: exam.title },
      ip: req.ip
    });
  });
  res.status(204).end();
}));

adminExamsRouter.post('/exams/:id/reject', requireActiveSchool, validateBody(rejectSchema), asyncHandler(async (req, res) => {
  await withTransaction(async (connection) => {
    const [rows] = await connection.execute(
      'SELECT * FROM exams WHERE id = ? AND school_id = ? FOR UPDATE',
      [req.params.id, req.currentSchool.id]
    );
    const exam = rows[0];
    if (!exam) throw errors.notFound();
    if (!['pending', 'approved'].includes(exam.status)) {
      throw new AppError(409, 'CONFLICT', '当前状态不能驳回');
    }
    await connection.execute(
      `UPDATE exams SET status = 'rejected', reviewer_id = ?, reviewed_at = UTC_TIMESTAMP(3),
         reject_reason = ? WHERE id = ?`,
      [req.admin.id, req.body.reason, exam.id]
    );
    await writeAudit(connection, {
      adminId: req.admin.id,
      schoolId: req.currentSchool.id,
      action: 'exam.reject',
      targetType: 'exam',
      targetId: exam.id,
      detail: { title: exam.title, reason: req.body.reason },
      ip: req.ip
    });
  });
  res.status(204).end();
}));
