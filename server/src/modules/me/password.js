import express from 'express';
import { z } from 'zod';
import { asyncHandler } from '../../utils/errors.js';
import { validateBody } from '../../middleware/validate.js';
import { changeUserPassword } from '../auth/service.js';

const router = express.Router();

const schema = z.object({
  currentPassword: z.string().min(1, '请输入当前密码'),
  newPassword: z.string().min(1, '请输入新密码'),
  confirmPassword: z.string().min(1, '请再次输入新密码')
}).refine((data) => data.newPassword === data.confirmPassword, {
  path: ['confirmPassword'],
  message: '两次输入的密码不一致'
});

router.post('/', validateBody(schema), asyncHandler(async (req, res) => {
  await changeUserPassword(req.user.id, req.body.currentPassword, req.body.newPassword, req.sessionID);
  res.status(204).end();
}));

export default router;
