import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { authenticator } from 'otplib';
import app from '../../src/app.js';
import { pool } from '../../src/db/pool.js';
import {
  adminSetup,
  getCsrf,
  loginUser,
  registerUser,
  resetDatabase,
  seedAdmin,
  setLastTotpStep
} from './helpers.js';
import { currentTotpStep } from '../../src/utils/totp.js';

let admin;
let adminSecret;

before(async () => {
  await resetDatabase();
  admin = await seedAdmin();
});

after(async () => {
  await pool.end();
});

test('注册 -> 待审核 -> 后台审核 -> 登录闭环', async () => {
  const userAgent = request.agent(app);
  const userCsrf = await getCsrf(userAgent);

  const registered = await registerUser(userAgent, userCsrf);
  assert.equal(registered.status, 201);
  assert.equal(registered.body.data.status, 'pending');

  const pendingLogin = await loginUser(userAgent, userCsrf, 'alice@mail.sysu.edu.cn');
  assert.equal(pendingLogin.status, 403);
  assert.equal(pendingLogin.body.error.code, 'USER_PENDING');

  const adminAgent = request.agent(app);
  const adminCsrf = await getCsrf(adminAgent);
  const setup = await adminSetup(adminAgent, adminCsrf);
  assert.equal(setup.recoveryCodes.length, 8);
  adminSecret = setup.secret;

  const registrations = await adminAgent.get('/api/admin/registrations?status=pending');
  assert.equal(registrations.status, 200);
  const registrationId = registrations.body.data[0].id;

  const approved = await adminAgent
    .post(`/api/admin/registrations/${registrationId}/approve`)
    .set('X-CSRF-Token', adminCsrf);
  assert.equal(approved.status, 204);

  const login = await loginUser(userAgent, userCsrf, 'alice@mail.sysu.edu.cn');
  assert.equal(login.status, 200);
  assert.equal(login.body.data.user.status, 'active');

  const home = await userAgent.get('/api/home');
  assert.equal(home.status, 200);

  const missingCsrf = await userAgent
    .post('/api/posts')
    .send({ section: 'study', title: '无 CSRF', body: '应被拒绝' });
  assert.equal(missingCsrf.status, 403);
  assert.equal(missingCsrf.body.error.code, 'CSRF_INVALID');

  const post = await userAgent
    .post('/api/posts')
    .set('X-CSRF-Token', userCsrf)
    .send({ section: 'study', title: '复习小组招人', body: '每周三晚图书馆' });
  assert.equal(post.status, 201);
  assert.equal(post.body.data.author, '乐乐');

  const me = await userAgent.get('/api/me');
  assert.equal(me.status, 200);
  assert.equal(me.body.data.user.nickname, '乐乐');

  const changed = await userAgent
    .post('/api/me/password')
    .set('X-CSRF-Token', userCsrf)
    .send({
      currentPassword: 'Student123',
      newPassword: 'NewStudent123',
      confirmPassword: 'NewStudent123'
    });
  assert.equal(changed.status, 204);

  await userAgent.post('/api/auth/logout').set('X-CSRF-Token', userCsrf);
  const oldLogin = await loginUser(userAgent, userCsrf, 'alice@mail.sysu.edu.cn');
  assert.equal(oldLogin.status, 401);

  const newLogin = await loginUser(userAgent, userCsrf, 'alice@mail.sysu.edu.cn', 'NewStudent123');
  assert.equal(newLogin.status, 200);
});

test('管理员日常登录需要 TOTP', async () => {
  const adminAgent = request.agent(app);
  const csrf = await getCsrf(adminAgent);

  const login = await adminAgent
    .post('/api/admin/auth/login')
    .set('X-CSRF-Token', csrf)
    .send({ username: 'admin', password: 'AdminCampus2026' });
  assert.equal(login.status, 200);
  assert.equal(login.body.data.stage, 'totp_required');

  const noCode = await adminAgent.get('/api/admin/dashboard');
  assert.equal(noCode.status, 401);

  await setLastTotpStep(admin.id, currentTotpStep() - 1);
  const code = authenticator.generate(adminSecret);
  const verified = await adminAgent
    .post('/api/admin/auth/totp')
    .set('X-CSRF-Token', csrf)
    .send({ code });
  assert.equal(verified.status, 200);

  const dashboard = await adminAgent.get('/api/admin/dashboard');
  assert.equal(dashboard.status, 200);
  assert.equal(dashboard.body.data.school.id, '1');
});

test('管理员接口缺少 CSRF 被拒绝', async () => {
  const adminAgent = request.agent(app);
  const csrf = await getCsrf(adminAgent);
  const login = await adminAgent
    .post('/api/admin/auth/login')
    .set('X-CSRF-Token', csrf)
    .send({ username: 'admin', password: 'AdminCampus2026' });
  assert.equal(login.status, 200);
  const response = await adminAgent
    .post('/api/admin/auth/totp')
    .send({ code: '123456' });
  assert.equal(response.status, 403);
  assert.equal(response.body.error.code, 'CSRF_INVALID');
});
