import express from 'express';
import { z } from 'zod';
import { asyncHandler, errors } from '../../utils/errors.js';
import { validateBody } from '../../middleware/validate.js';
import { requireActiveAdmin, requireAdminStage } from '../../middleware/auth.js';
import { adminLoginLimiter } from '../../middleware/rate-limit.js';
import { formatAdmin, formatSchool } from '../../utils/serializers.js';
import {
  allSchools,
  changeAdminPassword,
  completeRebind,
  completeSetup,
  createTotpSetup,
  firstActiveSchool,
  loginAdmin,
  regenerateRecoveryCodes,
  verifyAdminCredentialsAndTotp,
  verifyAdminTotp,
  verifyRecoveryCode
} from './service.js';

const router = express.Router();

const loginSchema = z.object({
  username: z.string().trim().min(1, '请输入管理员账号'),
  password: z.string().min(1, '请输入密码')
});
const codeSchema = z.object({ code: z.string().regex(/^\d{6}$/, '请输入 6 位动态验证码') });
const setupCompleteSchema = z.object({
  code: z.string().regex(/^\d{6}$/, '请输入 6 位动态验证码'),
  newPassword: z.string().min(1, '请输入新密码'),
  confirmPassword: z.string().min(1, '请再次输入新密码')
}).refine((data) => data.newPassword === data.confirmPassword, {
  path: ['confirmPassword'],
  message: '两次输入的密码不一致'
});
const recoverySchema = z.object({
  username: z.string().trim().min(1, '请输入管理员账号'),
  recoveryCode: z.string().trim().min(1, '请输入恢复码')
});
const passwordSchema = z.object({
  currentPassword: z.string().min(1, '请输入当前密码'),
  newPassword: z.string().min(1, '请输入新密码'),
  confirmPassword: z.string().min(1, '请再次输入新密码')
}).refine((data) => data.newPassword === data.confirmPassword, {
  path: ['confirmPassword'],
  message: '两次输入的密码不一致'
});
const rebindSchema = z.object({
  currentPassword: z.string().min(1, '请输入当前密码'),
  code: z.string().regex(/^\d{6}$/, '请输入 6 位动态验证码')
});

function saveSession(req) {
  return new Promise((resolve, reject) => {
    req.session.save((error) => (error ? reject(error) : resolve()));
  });
}

function regenerateSession(req) {
  return new Promise((resolve, reject) => {
    req.session.regenerate((error) => (error ? reject(error) : resolve()));
  });
}

async function setSession(req, values) {
  await regenerateSession(req);
  Object.assign(req.session, values);
  await saveSession(req);
}

function stageAllowedForSetup(stage) {
  return stage === 'setup_required' || stage === 'recovery_reset';
}

router.post('/login', adminLoginLimiter, validateBody(loginSchema), asyncHandler(async (req, res) => {
  const { admin, stage } = await loginAdmin(req.body.username, req.body.password);
  await setSession(req, { adminId: admin.id, stage });
  res.json({ data: { stage, admin: formatAdmin(admin) } });
}));

router.get('/me', requireAdminStage, asyncHandler(async (req, res) => {
  const schools = await allSchools();
  res.json({
    data: {
      admin: formatAdmin(req.admin),
      stage: req.adminStage,
      schools: schools.map(formatSchool),
      currentSchoolId: req.session.currentSchoolId ? String(req.session.currentSchoolId) : null
    }
  });
}));

router.post('/setup', requireAdminStage, asyncHandler(async (req, res) => {
  if (!stageAllowedForSetup(req.adminStage)) return res.status(409).json({ error: { code: 'CONFLICT', message: '当前阶段不需要绑定' } });
  const setup = await createTotpSetup(req.admin);
  req.session.pendingTotpSecretEncrypted = setup.encrypted.toString('base64');
  await saveSession(req);
  res.json({
    data: {
      otpauthUri: setup.keyUri,
      qrDataUrl: setup.qrDataUrl,
      manualKey: setup.secret
    }
  });
}));

router.post('/setup/complete', requireAdminStage, validateBody(setupCompleteSchema), asyncHandler(async (req, res) => {
  if (!stageAllowedForSetup(req.adminStage)) return res.status(409).json({ error: { code: 'CONFLICT', message: '当前阶段不需要绑定' } });
  const pending = req.session.pendingTotpSecretEncrypted;
  if (!pending) throw errors.adminSetupRequired();
  const encrypted = Buffer.from(pending, 'base64');
  const recoveryCodeId = req.session.recoveryCodeId || null;
  const recoveryCodes = await completeSetup(
    req.admin,
    encrypted,
    req.body.code,
    req.body.newPassword,
    recoveryCodeId,
    req.ip
  );
  const school = await firstActiveSchool();
  await setSession(req, {
    adminId: req.admin.id,
    stage: 'active',
    currentSchoolId: school?.id || null
  });
  const fresh = { ...req.admin, status: 'active', totp_enabled: 1, must_change_password: 0 };
  res.json({
    data: {
      admin: formatAdmin(fresh),
      currentSchoolId: school ? String(school.id) : null,
      recoveryCodes
    }
  });
}));

router.post('/totp', requireAdminStage, validateBody(codeSchema), asyncHandler(async (req, res) => {
  if (req.adminStage !== 'totp_required') return res.status(409).json({ error: { code: 'CONFLICT', message: '当前阶段不需要动态码' } });
  await verifyAdminTotp(req.admin, req.body.code);
  const school = await firstActiveSchool();
  await setSession(req, {
    adminId: req.admin.id,
    stage: 'active',
    currentSchoolId: school?.id || null
  });
  const schools = await allSchools();
  res.json({
    data: {
      admin: formatAdmin(req.admin),
      currentSchoolId: school ? String(school.id) : null,
      schools: schools.map(formatSchool)
    }
  });
}));

router.post('/recovery/verify', validateBody(recoverySchema), asyncHandler(async (req, res) => {
  const { admin, recoveryCodeId } = await verifyRecoveryCode(req.body.username, req.body.recoveryCode, req.ip);
  await setSession(req, {
    adminId: admin.id,
    stage: 'recovery_reset',
    recoveryCodeId
  });
  res.json({ data: { stage: 'recovery_reset', admin: formatAdmin(admin) } });
}));

router.post('/logout', asyncHandler(async (req, res) => {
  if (!req.session) return res.status(204).end();
  req.session.destroy(() => res.status(204).end());
}));

router.post('/change-password', requireAdminStage, requireActiveAdmin, validateBody(passwordSchema), asyncHandler(async (req, res) => {
  await changeAdminPassword(
    req.admin.id,
    req.body.currentPassword,
    req.body.newPassword,
    req.sessionID,
    req.ip
  );
  res.status(204).end();
}));

router.post('/totp/rebind', requireAdminStage, requireActiveAdmin, validateBody(rebindSchema), asyncHandler(async (req, res) => {
  await verifyAdminCredentialsAndTotp(req.admin, req.body.currentPassword, req.body.code);
  const setup = await createTotpSetup(req.admin);
  req.session.pendingTotpSecretEncrypted = setup.encrypted.toString('base64');
  await saveSession(req);
  res.json({ data: { otpauthUri: setup.keyUri, qrDataUrl: setup.qrDataUrl, manualKey: setup.secret } });
}));

router.post('/totp/rebind/complete', requireAdminStage, requireActiveAdmin, validateBody(codeSchema), asyncHandler(async (req, res) => {
  const pending = req.session.pendingTotpSecretEncrypted;
  if (!pending) throw errors.adminSetupRequired();
  const encrypted = Buffer.from(pending, 'base64');
  await completeRebind(req.admin.id, encrypted, req.body.code, req.ip);
  req.session.pendingTotpSecretEncrypted = null;
  await saveSession(req);
  res.status(204).end();
}));

router.post('/recovery-codes', requireAdminStage, requireActiveAdmin, validateBody(codeSchema), asyncHandler(async (req, res) => {
  const codes = await regenerateRecoveryCodes(req.admin.id, req.body.code, req.ip);
  res.json({ data: { recoveryCodes: codes } });
}));

export default router;
