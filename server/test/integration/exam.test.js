import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import app from '../../src/app.js';
import { pool } from '../../src/db/pool.js';
import {
  adminSetup,
  createUser,
  getCsrf,
  loginUser,
  pdfBuffer,
  resetDatabase,
  seedAdmin
} from './helpers.js';

let userAgent;
let userCsrf;
let adminAgent;
let adminCsrf;

before(async () => {
  await resetDatabase();
  await seedAdmin();
  await createUser({
    schoolId: 1,
    studentId: '23331000',
    email: 'alice@mail.sysu.edu.cn',
    nickname: '乐乐'
  });

  userAgent = request.agent(app);
  userCsrf = await getCsrf(userAgent);
  const login = await loginUser(userAgent, userCsrf, 'alice@mail.sysu.edu.cn');
  assert.equal(login.status, 200);

  adminAgent = request.agent(app);
  adminCsrf = await getCsrf(adminAgent);
  await adminSetup(adminAgent, adminCsrf);
});

after(async () => {
  await pool.end();
});

async function uploadExam(title) {
  return userAgent
    .post('/api/exams')
    .set('X-CSRF-Token', userCsrf)
    .field('title', title)
    .field('subject', '高等数学')
    .field('semester', '2025 秋')
    .field('examType', '期末')
    .field('hasAnswer', 'true')
    .attach('file', pdfBuffer(), 'exam.pdf');
}

test('真题上传 -> 审核 -> 列表 -> 下载', async () => {
  const uploaded = await uploadExam('高等数学 2025 秋期末');
  assert.equal(uploaded.status, 201);
  assert.equal(uploaded.body.data.status, 'pending');
  const examId = uploaded.body.data.id;

  const beforeReview = await userAgent.get('/api/exams');
  assert.equal(beforeReview.body.data.length, 0);

  const approved = await adminAgent
    .post(`/api/admin/exams/${examId}/approve`)
    .set('X-CSRF-Token', adminCsrf);
  assert.equal(approved.status, 204);

  const afterReview = await userAgent.get('/api/exams');
  assert.equal(afterReview.status, 200);
  assert.equal(afterReview.body.data.length, 1);
  assert.equal(afterReview.body.data[0].id, examId);

  const download = await userAgent.get(`/api/exams/${examId}/download`);
  assert.equal(download.status, 200);
  assert.match(download.headers['content-type'], /application\/pdf/);
  assert.ok(download.body.length > 0);
});

test('驳回原因对上传者可见，非法文件被拒绝', async () => {
  const uploaded = await uploadExam('数据结构 2025 春期末');
  assert.equal(uploaded.status, 201);
  const examId = uploaded.body.data.id;

  const rejected = await adminAgent
    .post(`/api/admin/exams/${examId}/reject`)
    .set('X-CSRF-Token', adminCsrf)
    .send({ reason: '文件不清晰，请重新上传' });
  assert.equal(rejected.status, 204);

  const mine = await userAgent.get('/api/me/exams?pageSize=50');
  const target = mine.body.data.find((exam) => exam.id === examId);
  assert.equal(target.status, 'rejected');
  assert.equal(target.rejectReason, '文件不清晰，请重新上传');

  const invalid = await userAgent
    .post('/api/exams')
    .set('X-CSRF-Token', userCsrf)
    .field('title', '非法文件')
    .field('subject', '测试')
    .field('semester', '2025 秋')
    .field('examType', '期末')
    .attach('file', Buffer.from('not a pdf'), 'bad.txt');
  assert.equal(invalid.status, 415);
  assert.equal(invalid.body.error.code, 'FILE_TYPE_NOT_ALLOWED');
});
