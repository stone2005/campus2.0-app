import { queryOne } from '../db/pool.js';
import { errors } from '../utils/errors.js';

export async function requireUser(req, res, next) {
  try {
    if (!req.session?.userId) return next(errors.unauthenticated());
    const row = await queryOne(
      `SELECT u.*, s.name AS school_name, s.status AS school_status
       FROM users u JOIN schools s ON s.id = u.school_id
       WHERE u.id = ?`,
      [req.session.userId]
    );
    if (!row) return next(errors.unauthenticated());
    if (row.status === 'pending') return next(errors.userPending());
    if (row.status === 'rejected') return next(errors.userRejected(row.reject_reason));
    if (row.status === 'disabled') return next(errors.userDisabled());
    if (row.school_status !== 'active') return next(errors.schoolDisabled());
    req.user = row;
    req.school = { id: row.school_id, name: row.school_name, status: row.school_status };
    next();
  } catch (error) {
    next(error);
  }
}

export function requirePasswordChanged(req, res, next) {
  if (req.user?.must_change_password) return next(errors.passwordChangeRequired());
  next();
}

export async function requireAdminStage(req, res, next) {
  try {
    if (!req.session?.adminId) return next(errors.unauthenticated());
    const row = await queryOne('SELECT * FROM admin_users WHERE id = ?', [req.session.adminId]);
    if (!row) return next(errors.unauthenticated());
    if (row.status === 'disabled') return next(errors.adminDisabled());
    req.admin = row;
    req.adminStage = req.session.stage;
    next();
  } catch (error) {
    next(error);
  }
}

export function requireActiveAdmin(req, res, next) {
  if (req.adminStage === 'setup_required' || req.adminStage === 'recovery_reset') {
    return next(errors.adminSetupRequired());
  }
  if (req.adminStage !== 'active') return next(errors.adminTotpRequired());
  next();
}

export async function requireSchool(req, res, next) {
  try {
    const schoolId = req.session?.currentSchoolId;
    if (!schoolId) return next(errors.noActiveSchool());
    const school = await queryOne('SELECT * FROM schools WHERE id = ?', [schoolId]);
    if (!school) return next(errors.noActiveSchool());
    req.currentSchool = school;
    next();
  } catch (error) {
    next(error);
  }
}

export function requireActiveSchool(req, res, next) {
  if (req.currentSchool?.status !== 'active') return next(errors.schoolDisabled());
  next();
}
