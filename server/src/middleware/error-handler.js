import { ZodError } from 'zod';
import { AppError, mapDbError } from '../utils/errors.js';

export function apiNotFound(req, res) {
  res.status(404).json({
    error: { code: 'NOT_FOUND', message: '接口不存在', requestId: req.id }
  });
}

export function errorHandler(error, req, res, next) {
  if (res.headersSent) return next(error);

  let appError = error;

  if (error instanceof ZodError) {
    const fields = {};
    for (const issue of error.issues) {
      const key = issue.path.join('.') || '_';
      if (!fields[key]) fields[key] = issue.message;
    }
    appError = new AppError(422, 'VALIDATION_ERROR', '请求参数不合法', { fields });
  } else if (error?.name === 'MulterError') {
    if (error.code === 'LIMIT_FILE_SIZE') {
      appError = new AppError(413, 'FILE_TOO_LARGE', '文件超过大小限制');
    } else {
      appError = new AppError(400, 'VALIDATION_ERROR', error.message);
    }
  } else if (error instanceof SyntaxError && error.status === 400 && 'body' in error) {
    appError = new AppError(400, 'VALIDATION_ERROR', '请求体格式不正确');
  } else if (!(error instanceof AppError)) {
    const mapped = mapDbError(error);
    if (mapped) appError = mapped;
  }

  if (!(appError instanceof AppError)) {
    console.error(`[${req.id}] unhandled error`, error);
    appError = new AppError(500, 'INTERNAL_ERROR', '服务器内部错误');
  }

  res.status(appError.status).json({
    error: {
      code: appError.code,
      message: appError.message,
      details: appError.details ?? null,
      requestId: req.id
    }
  });
}
