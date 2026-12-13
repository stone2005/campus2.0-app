import express from 'express';
import { z } from 'zod';
import { config } from '../../config/env.js';
import { asyncHandler, errors } from '../../utils/errors.js';
import { validateBody } from '../../middleware/validate.js';
import { requireUser } from '../../middleware/auth.js';
import { loginLimiter, registerLimiter } from '../../middleware/rate-limit.js';
import { changeUserPassword, loginUser, registerUser } from './service.js';
import { formatUser } from '../../utils/serializers.js';

const router = express.Router();

const registerSchema = z.object({
  schoolId: z.coerce.number().int().positive(),
  degree: z.enum(['bachelor', 'master', 'phd']),
  enrollYear: z.coerce.number().int().min(2000).max(2100),
  studentId: z.string().trim().regex(/^\d{6,20}$/, '学号需为 6-20 位数字'),
  email: z.string().trim().email('邮箱格式不正确').max(255),
  nickname: z.string().trim().min(2, '昵称至少 2 个字符').max(16, '昵称最多 16 个字符'),
  password: z.string().min(8).max(20).regex(/[A-Za-z]/, '密码需包含字母').regex(/\d/, '密码需包含数字'),
  confirmPassword: z.string(),
  agreed: z.boolean()
}).refine((data) => data.password === data.confirmPassword, {
  path: ['confirmPassword'],
  message: '两次输入的密码不一致'
}).refine((data) => data.agreed, {
  path: ['agreed'],
  message: '请先阅读并同意用户协议'
});

const loginSchema = z.object({
  account: z.string().trim().min(1, '请输入学号或邮箱'),
  password: z.string().min(1, '请输入密码'),
  rememberMe: z.boolean().optional().default(false)
});

const passwordSchema = z.object({
  currentPassword: z.string().min(1, '请输入当前密码'),
  newPassword: z.string().min(1, '请输入新密码'),
  confirmPassword: z.string().min(1, '请再次输入新密码')
}).refine((data) => data.newPassword === data.confirmPassword, {
  path: ['confirmPassword'],
  message: '两次输入的密码不一致'
});

router.post('/register', registerLimiter, validateBody(registerSchema), asyncHandler(async (req, res) => {
  const result = await registerUser(req.body);
  res.status(201).json({ data: result });
}));

router.post('/login', loginLimiter, validateBody(loginSchema), asyncHandler(async (req, res) => {
  const user = await loginUser(req.body.account, req.body.password);
  req.session.regenerate((error) => {
    if (error) return res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: '登录失败' } });
    req.session.userId = user.id;
    req.session.cookie.maxAge = req.body.rememberMe ? config.session.userMaxAgeMs : null;
    req.session.save((saveError) => {
      if (saveError) return res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: '登录失败' } });
      res.json({ data: { user } });
    });
  });
}));

router.post('/logout', asyncHandler(async (req, res) => {
  if (!req.session) return res.status(204).end();
  req.session.destroy(() => {
    res.clearCookie(config.session.userCookieName);
    res.status(204).end();
  });
}));

router.get('/me', requireUser, asyncHandler(async (req, res) => {
  res.json({ data: { user: formatUser(req.user) } });
}));

router.post('/me/password', requireUser, validateBody(passwordSchema), asyncHandler(async (req, res) => {
  await changeUserPassword(req.user.id, req.body.currentPassword, req.body.newPassword, req.sessionID);
  res.status(204).end();
}));

export default router;
