import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import app from '../../src/app.js';
import { pool } from '../../src/db/pool.js';
import {
  adminSetup,
  createAppForSchool,
  createExamForSchool,
  createPostForSchool,
  createUser,
  getCsrf,
  loginUser,
  resetDatabase,
  seedAdmin
} from './helpers.js';

let userA;
let userB;
let appA;
let appB;
let examA;
let examB;
let postA;
let postB;

before(async () => {
  await resetDatabase();
  const admin = await seedAdmin();
  userA = await createUser({
    schoolId: 1,
    studentId: '23331000',
    email: 'alice@mail.sysu.edu.cn',
    nickname: '乐乐'
  });
  userB = await createUser({
    schoolId: 2,
    studentId: '20240001',
    email: 'bob@mail.scut.edu.cn',
    nickname: '华工同学'
  });
  appA = await createAppForSchool({ schoolId: 1, adminId: admin.id, name: 'A校应用' });
  appB = await createAppForSchool({ schoolId: 2, adminId: admin.id, name: 'B校应用' });
  examA = await createExamForSchool({ schoolId: 1, uploaderId: userA.id, title: 'A校真题' });
  examB = await createExamForSchool({ schoolId: 2, uploaderId: userB.id, title: 'B校真题' });
  postA = await createPostForSchool({ schoolId: 1, authorId: userA.id, title: 'A校帖子' });
  postB = await createPostForSchool({ schoolId: 2, authorId: userB.id, title: 'B校帖子' });
});

after(async () => {
  await pool.end();
});

test('用户只能看到本校内容，跨校按 id 访问返回 404', async () => {
  const agentA = request.agent(app);
  const csrfA = await getCsrf(agentA);
  assert.equal((await loginUser(agentA, csrfA, 'alice@mail.sysu.edu.cn')).status, 200);

  const appsA = await agentA.get('/api/apps');
  assert.equal(appsA.status, 200);
  assert.equal(appsA.body.data.length, 1);
  assert.equal(appsA.body.data[0].id, String(appA));

  const crossApp = await agentA.get(`/api/apps/${appB}/download`);
  assert.equal(crossApp.status, 404);

  const examsA = await agentA.get('/api/exams');
  assert.equal(examsA.status, 200);
  assert.equal(examsA.body.data.length, 1);
  assert.equal(examsA.body.data[0].id, String(examA));

  const crossExam = await agentA.get(`/api/exams/${examB}/download`);
  assert.equal(crossExam.status, 404);

  const postsA = await agentA.get('/api/posts');
  assert.equal(postsA.status, 200);
  assert.equal(postsA.body.data.length, 1);
  assert.equal(postsA.body.data[0].id, String(postA));

  const agentB = request.agent(app);
  const csrfB = await getCsrf(agentB);
  assert.equal((await loginUser(agentB, csrfB, 'bob@mail.scut.edu.cn')).status, 200);
  const appsB = await agentB.get('/api/apps');
  assert.equal(appsB.body.data.length, 1);
  assert.equal(appsB.body.data[0].id, String(appB));
});

test('管理员切换学校后只能管理当前学校', async () => {
  const adminAgent = request.agent(app);
  const csrf = await getCsrf(adminAgent);
  await adminSetup(adminAgent, csrf);

  const dashboardA = await adminAgent.get('/api/admin/dashboard');
  assert.equal(dashboardA.status, 200);
  assert.equal(dashboardA.body.data.school.id, '1');
  assert.equal(dashboardA.body.data.kpis.apps, 1);

  const switched = await adminAgent
    .post('/api/admin/context/school')
    .set('X-CSRF-Token', csrf)
    .send({ schoolId: 2 });
  assert.equal(switched.status, 200);

  const dashboardB = await adminAgent.get('/api/admin/dashboard');
  assert.equal(dashboardB.body.data.school.id, '2');
  assert.equal(dashboardB.body.data.kpis.apps, 1);

  const adminApps = await adminAgent.get('/api/admin/apps');
  assert.equal(adminApps.body.data.length, 1);
  assert.equal(adminApps.body.data[0].id, String(appB));

  const crossReview = await adminAgent
    .post(`/api/admin/exams/${examA}/approve`)
    .set('X-CSRF-Token', csrf);
  assert.equal(crossReview.status, 404);
});
