export function requestLogger(req, res, next) {
  const startedAt = Date.now();
  res.on('finish', () => {
    if (req.originalUrl === '/api/health') return;
    const actor = req.user?.id ? `user:${req.user.id}` : req.admin?.id ? `admin:${req.admin.id}` : '-';
    console.log(
      `${req.method} ${req.originalUrl} ${res.statusCode} ${Date.now() - startedAt}ms ` +
      `req=${req.id} actor=${actor}`
    );
  });
  next();
}
