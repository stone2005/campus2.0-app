export class AppError extends Error {
  constructor(status, code, message, details = null) {
    super(message);
    this.name = 'AppError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export const errors = {
  validation: (details) => new AppError(422, 'VALIDATION_ERROR', '请求参数不合法', details),
  unauthenticated: (message = '请先登录') => new AppError(401, 'UNAUTHENTICATED', message),
  forbidden: (message = '没有权限') => new AppError(403, 'FORBIDDEN', message),
  notFound: (message = '内容不存在或无权访问') => new AppError(404, 'NOT_FOUND', message),
  conflict: (message = '操作冲突') => new AppError(409, 'CONFLICT', message),
  passwordChangeRequired: () => new AppError(403, 'PASSWORD_CHANGE_REQUIRED', '请先修改密码'),
  userPending: () => new AppError(403, 'USER_PENDING', '注册已提交，请等待管理员审核'),
  userRejected: (reason) => new AppError(403, 'USER_REJECTED', '审核未通过', { reason }),
  userDisabled: () => new AppError(403, 'USER_DISABLED', '账号已停用，请联系管理员'),
  adminDisabled: () => new AppError(403, 'ADMIN_DISABLED', '管理员账号已停用'),
  schoolDisabled: () => new AppError(409, 'SCHOOL_DISABLED', '学校已停用'),
  invalidCredentials: () => new AppError(401, 'AUTH_INVALID_CREDENTIALS', '账号或密码错误'),
  csrf: () => new AppError(403, 'CSRF_INVALID', 'CSRF 校验失败，请刷新页面重试'),
  rateLimited: () => new AppError(429, 'RATE_LIMITED', '请求过于频繁，请稍后再试'),
  fileTooLarge: () => new AppError(413, 'FILE_TOO_LARGE', '文件超过大小限制'),
  fileType: () => new AppError(415, 'FILE_TYPE_NOT_ALLOWED', '文件类型不允许'),
  adminSetupRequired: () => new AppError(403, 'ADMIN_SETUP_REQUIRED', '请先完成管理员首次设置'),
  adminTotpRequired: () => new AppError(401, 'ADMIN_TOTP_REQUIRED', '请输入动态验证码'),
  adminTotpInvalid: () => new AppError(401, 'ADMIN_TOTP_INVALID', '动态验证码错误、已过期或已被使用；同一动态码只能使用一次，请等待下一个 30 秒窗口后重试'),
  adminLocked: () => new AppError(423, 'ADMIN_LOCKED', '管理员账号已锁定，请稍后再试'),
  recoveryInvalid: () => new AppError(401, 'RECOVERY_CODE_INVALID', '恢复码无效'),
  recoveryUsed: () => new AppError(409, 'RECOVERY_CODE_USED', '恢复码已使用'),
  noActiveSchool: () => new AppError(409, 'NO_ACTIVE_SCHOOL', '没有可用学校，请先启用学校')
};

export function asyncHandler(fn) {
  return (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
}

export function mapDbError(error) {
  if (error && error.code === 'ER_DUP_ENTRY') {
    const message = String(error.message || '');
    if (message.includes('uk_users_email')) return new AppError(409, 'EMAIL_TAKEN', '该邮箱已注册');
    if (message.includes('uk_users_school_student')) return new AppError(409, 'STUDENT_ID_TAKEN', '该学号已在本校注册');
    if (message.includes('uk_users_school_nickname')) return new AppError(409, 'NICKNAME_TAKEN', '该昵称已在本校使用');
    return new AppError(409, 'CONFLICT', '数据已存在');
  }
  if (error && error.code === 'ER_ROW_IS_REFERENCED_2') {
    return new AppError(409, 'CONFLICT', '该数据仍被引用，无法操作');
  }
  return null;
}
