import { query, queryOne } from '../../db/pool.js';
import { errors } from '../../utils/errors.js';
import { hashPassword, verifyPassword, validateUserPassword } from '../../utils/password.js';
import { sha256Hex } from '../../utils/crypto.js';
import { formatUser } from '../../utils/serializers.js';
import { AppError } from '../../utils/errors.js';

function emailDomain(email) {
  return String(email).split('@')[1]?.toLowerCase() || '';
}

export async function registerUser(input) {
  const school = await queryOne('SELECT * FROM schools WHERE id = ?', [input.schoolId]);
  if (!school) throw new AppError(422, 'VALIDATION_ERROR', '学校不存在');
  if (school.status !== 'active') throw errors.schoolDisabled();

  const domains = await query('SELECT domain FROM school_email_domains WHERE school_id = ?', [school.id]);
  const email = input.email.trim().toLowerCase();
  const domainAllowed = domains.some((item) => emailDomain(email) === String(item.domain).toLowerCase());
  if (!domainAllowed) {
    throw new AppError(422, 'EMAIL_DOMAIN_NOT_ALLOWED', '邮箱后缀不属于所选学校');
  }

  const studentId = input.studentId.trim();
  const nickname = input.nickname.trim();
  const passwordHash = await hashPassword(input.password);

  const byEmail = await queryOne('SELECT * FROM users WHERE email = ?', [email]);
  const byStudent = await queryOne(
    'SELECT * FROM users WHERE school_id = ? AND student_id = ?',
    [school.id, studentId]
  );

  let candidate = null;
  if (byEmail) {
    if (byEmail.status !== 'rejected') throw new AppError(409, 'EMAIL_TAKEN', '该邮箱已注册');
    if (String(byEmail.school_id) !== String(school.id)) {
      throw new AppError(409, 'EMAIL_TAKEN', '该邮箱已被其他学校的记录使用');
    }
    candidate = byEmail;
  }
  if (byStudent) {
    if (byStudent.status !== 'rejected') {
      throw new AppError(409, 'STUDENT_ID_TAKEN', '该学号已在本校注册');
    }
    if (candidate && String(candidate.id) !== String(byStudent.id)) {
      throw new AppError(409, 'CONFLICT', '学号与邮箱匹配到不同的历史记录，请联系管理员');
    }
    candidate = byStudent;
  }

  const nicknameOwner = await queryOne(
    `SELECT id FROM users
     WHERE school_id = ? AND nickname_key = ? AND id <> ?`,
    [school.id, nickname, candidate?.id || 0]
  );
  if (nicknameOwner) throw new AppError(409, 'NICKNAME_TAKEN', '该昵称已在本校使用');

  if (candidate) {
    await query(
      `UPDATE users SET
         school_id = ?, student_id = ?, email = ?, nickname = ?, password_hash = ?,
         degree = ?, enroll_year = ?, status = 'pending',
         reject_reason = NULL, reviewed_by = NULL, reviewed_at = NULL,
         must_change_password = 0, temp_password_expires_at = NULL,
         submitted_at = UTC_TIMESTAMP(3)
       WHERE id = ?`,
      [
        school.id, studentId, email, nickname, passwordHash,
        input.degree, input.enrollYear, candidate.id
      ]
    );
    return { status: 'pending', message: '注册已提交，请等待管理员审核' };
  }

  await query(
    `INSERT INTO users
      (school_id, student_id, email, nickname, password_hash, degree, enroll_year, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'pending')`,
    [school.id, studentId, email, nickname, passwordHash, input.degree, input.enrollYear]
  );

  return { status: 'pending', message: '注册已提交，请等待管理员审核' };
}

export async function loginUser(account, password) {
  const value = String(account || '').trim();
  const rows = value.includes('@')
    ? await query(
      `SELECT u.*, s.name AS school_name, s.status AS school_status
       FROM users u JOIN schools s ON s.id = u.school_id
       WHERE u.email = ?`,
      [value.toLowerCase()]
    )
    : await query(
      `SELECT u.*, s.name AS school_name, s.status AS school_status
       FROM users u JOIN schools s ON s.id = u.school_id
       WHERE u.student_id = ?`,
      [value]
    );

  if (!rows.length) throw errors.invalidCredentials();
  if (rows.length > 1) {
    throw new AppError(409, 'AMBIGUOUS_ACCOUNT', '该学号在多个学校存在，请使用校园邮箱登录');
  }

  const user = rows[0];
  if (user.locked_until && new Date(user.locked_until).getTime() > Date.now()) {
    throw new AppError(423, 'USER_LOCKED', '登录失败次数过多，请稍后再试');
  }

  const passwordOk = await verifyPassword(user.password_hash, String(password || ''));
  if (!passwordOk) {
    const nextAttempts = Number(user.failed_login_attempts || 0) + 1;
    if (nextAttempts >= 5) {
      await query(
        'UPDATE users SET failed_login_attempts = ?, locked_until = DATE_ADD(UTC_TIMESTAMP(3), INTERVAL 15 MINUTE) WHERE id = ?',
        [nextAttempts, user.id]
      );
    } else {
      await query('UPDATE users SET failed_login_attempts = ? WHERE id = ?', [nextAttempts, user.id]);
    }
    throw errors.invalidCredentials();
  }

  if (user.status === 'pending') throw errors.userPending();
  if (user.status === 'rejected') throw errors.userRejected(user.reject_reason);
  if (user.status === 'disabled') throw errors.userDisabled();
  if (user.school_status !== 'active') throw errors.schoolDisabled();

  await query(
    'UPDATE users SET failed_login_attempts = 0, locked_until = NULL, last_login_at = UTC_TIMESTAMP(3) WHERE id = ?',
    [user.id]
  );

  return formatUser(user);
}

export async function changeUserPassword(userId, currentPassword, newPassword, currentSessionId) {
  const user = await queryOne('SELECT * FROM users WHERE id = ?', [userId]);
  if (!user) throw errors.unauthenticated();

  const currentOk = await verifyPassword(user.password_hash, String(currentPassword || ''));
  if (!currentOk) throw new AppError(422, 'VALIDATION_ERROR', '当前密码不正确', { fields: { currentPassword: '当前密码不正确' } });
  if (currentPassword === newPassword) {
    throw new AppError(422, 'VALIDATION_ERROR', '新密码不能与当前密码相同', { fields: { newPassword: '新密码不能与当前密码相同' } });
  }
  if (!validateUserPassword(newPassword)) {
    throw new AppError(422, 'VALIDATION_ERROR', '密码需 8-20 位且同时包含字母和数字', { fields: { newPassword: '密码需 8-20 位且同时包含字母和数字' } });
  }

  const passwordHash = await hashPassword(newPassword);
  await query(
    `UPDATE users SET password_hash = ?, must_change_password = 0,
       temp_password_expires_at = NULL, updated_at = UTC_TIMESTAMP(3)
     WHERE id = ?`,
    [passwordHash, userId]
  );
  await query(
    'DELETE FROM user_sessions WHERE user_id = ? AND id <> ?',
    [userId, sha256Hex(currentSessionId)]
  );
}
