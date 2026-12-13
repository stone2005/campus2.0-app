import session from 'express-session';
import { config } from '../config/env.js';
import { MysqlSessionStore } from './mysql-session-store.js';

const userStore = new MysqlSessionStore({
  table: 'user_sessions',
  subjectField: 'userId',
  subjectColumn: 'user_id',
  defaultMaxAgeMs: config.session.userMaxAgeMs
});

const adminStore = new MysqlSessionStore({
  table: 'admin_sessions',
  subjectField: 'adminId',
  subjectColumn: 'admin_id',
  extraFields: [
    { field: 'currentSchoolId', column: 'current_school_id' },
    { field: 'stage', column: 'stage' }
  ],
  defaultMaxAgeMs: config.session.adminMaxAgeMs
});

const baseOptions = {
  resave: false,
  saveUninitialized: false,
  rolling: true,
  proxy: config.isProd,
  cookie: {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.isProd,
    path: '/'
  }
};

export const userSession = session({
  ...baseOptions,
  name: config.session.userCookieName,
  secret: config.sessionSecret,
  store: userStore,
  cookie: { ...baseOptions.cookie, maxAge: null }
});

export const adminSession = session({
  ...baseOptions,
  name: config.session.adminCookieName,
  secret: config.adminSessionSecret,
  store: adminStore,
  cookie: { ...baseOptions.cookie, maxAge: config.session.adminMaxAgeMs }
});
