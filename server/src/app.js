import express from 'express';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { config } from './config/env.js';
import { pool } from './db/pool.js';
import { requestId } from './middleware/request-id.js';
import { requestLogger } from './middleware/request-logger.js';
import { errorHandler, apiNotFound } from './middleware/error-handler.js';
import { csrfProtection, issueCsrf } from './middleware/csrf.js';
import { userSession, adminSession } from './middleware/session.js';
import { requireActiveAdmin, requireAdminStage, requirePasswordChanged, requireSchool, requireUser } from './middleware/auth.js';
import { asyncHandler } from './utils/errors.js';

import authRoutes from './modules/auth/routes.js';
import adminAuthRoutes from './modules/admin-auth/routes.js';
import { adminSchoolsRouter, publicSchoolsRouter } from './modules/schools/routes.js';
import usersAdminRouter from './modules/users/routes.js';
import meRouter from './modules/me/routes.js';
import passwordRouter from './modules/me/password.js';
import { adminAppsRouter, userAppsRouter } from './modules/apps/routes.js';
import { adminExamsRouter, userExamsRouter } from './modules/exams/routes.js';
import { adminPostsRouter, userPostsRouter } from './modules/posts/routes.js';
import dashboardRouter from './modules/dashboard/routes.js';
import homeRouter from './modules/home/routes.js';

const app = express();

app.set('trust proxy', config.isProd ? 1 : false);
app.use(requestId);
app.use(requestLogger);
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      imgSrc: ["'self'", 'data:'],
      styleSrc: ["'self'", "'unsafe-inline'"],
      scriptSrc: ["'self'"],
      connectSrc: ["'self'"],
      fontSrc: ["'self'"],
      objectSrc: ["'none'"],
      baseUri: ["'self'"],
      frameAncestors: ["'none'"]
    }
  }
}));
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: false }));
app.use(cookieParser());

app.get('/api/health', asyncHandler(async (req, res) => {
  await pool.query('SELECT 1');
  res.json({ data: { status: 'ok', db: 'ok' } });
}));

app.get('/api/csrf', issueCsrf);
app.use('/api', csrfProtection);

app.use('/api/schools', publicSchoolsRouter);

app.use('/api/auth', userSession, authRoutes);
app.use('/api/admin/auth', adminSession, adminAuthRoutes);

const adminRoot = express.Router();
adminRoot.use(requireAdminStage, requireActiveAdmin);
adminRoot.use(adminSchoolsRouter);
adminRoot.use(requireSchool, dashboardRouter);
adminRoot.use(requireSchool, usersAdminRouter);
adminRoot.use(requireSchool, adminAppsRouter);
adminRoot.use(requireSchool, adminExamsRouter);
adminRoot.use(requireSchool, adminPostsRouter);
adminRoot.use(apiNotFound);
app.use('/api/admin', adminSession, adminRoot);

app.use('/api/me/password', userSession, requireUser, passwordRouter);
app.use('/api/home', userSession, requireUser, requirePasswordChanged, homeRouter);
app.use('/api/me', userSession, requireUser, requirePasswordChanged, meRouter);
app.use('/api/apps', userSession, requireUser, requirePasswordChanged, userAppsRouter);
app.use('/api/exams', userSession, requireUser, requirePasswordChanged, userExamsRouter);
app.use('/api/posts', userSession, requireUser, requirePasswordChanged, userPostsRouter);

app.use('/api', apiNotFound);

if (!config.isProd) {
  app.use(express.static(config.webDir));
}

app.use(errorHandler);

export default app;
