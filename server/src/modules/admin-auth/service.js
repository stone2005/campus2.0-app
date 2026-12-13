import { pool, query, queryOne, withTransaction } from '../../db/pool.js';
import { errors } from '../../utils/errors.js';
import { AppError } from '../../utils/errors.js';
import { hashPassword, verifyPassword, validateAdminPassword } from '../../utils/password.js';
import {
  decryptSecret,
  encryptSecret,
  generateRecoveryCodes,
  hashRecoveryCode,
  safeEqual,
  sha256Hex
} from '../../utils/crypto.js';
import {
  currentTotpStep,
  generateTotpSecret,
  totpKeyUri,
  totpQrDataUrl,
  verifyTotp
} from '../../utils/totp.js';
import { writeAudit } from '../audit/service.js';

export async function findAdminByUsername(username) {
  return queryOne('SELECT * FROM admin_users WHERE username = ?', [username]);
}

export async function loginAdmin(username, password) {
  const admin = await findAdminByUsername(String(username || '').trim());
  if (!admin) throw errors.invalidCredentials();

  if (admin.locked_until && new Date(admin.locked_until).getTime() > Date.now()) {
    throw errors.adminLocked();
  }

  const passwordOk = await verifyPassword(admin.password_hash, String(password || ''));
  if (!passwordOk) {
    const attempts = Number(admin.failed_attempts || 0) + 1;
    if (attempts >= 5) {
      await query(
        'UPDATE admin_users SET failed_attempts = ?, locked_until = DATE_ADD(UTC_TIMESTAMP(3), INTERVAL 15 MINUTE) WHERE id = ?',
        [attempts, admin.id]
      );
    } else {
      await query('UPDATE admin_users SET failed_attempts = ? WHERE id = ?', [attempts, admin.id]);
    }
    throw errors.invalidCredentials();
  }

  if (admin.status === 'disabled') throw errors.adminDisabled();

  await query(
    'UPDATE admin_users SET failed_attempts = 0, locked_until = NULL WHERE id = ?',
    [admin.id]
  );

  const stage = (!admin.totp_enabled || admin.must_change_password) ? 'setup_required' : 'totp_required';
  return { admin, stage };
}

export async function firstActiveSchool() {
  return queryOne('SELECT * FROM schools WHERE status = ? ORDER BY id ASC LIMIT 1', ['active']);
}

export async function allSchools() {
  return query('SELECT * FROM schools ORDER BY id ASC');
}

export async function createTotpSetup(admin) {
  const secret = generateTotpSecret();
  const encrypted = encryptSecret(secret);
  return {
    secret,
    keyUri: totpKeyUri(admin.username, secret),
    qrDataUrl: await totpQrDataUrl(admin.username, secret),
    encrypted
  };
}

export async function verifyAdminTotp(admin, code) {
  if (!admin.totp_enabled || !admin.totp_secret_encrypted) {
    throw errors.adminSetupRequired();
  }
  const secret = decryptSecret(admin.totp_secret_encrypted);
  if (!verifyTotp(code, secret)) throw errors.adminTotpInvalid();

  const step = currentTotpStep();
  if (admin.last_totp_step != null && Number(admin.last_totp_step) >= step) {
    throw errors.adminTotpInvalid();
  }
  await query(
    'UPDATE admin_users SET last_totp_step = ?, last_login_at = UTC_TIMESTAMP(3) WHERE id = ?',
    [step, admin.id]
  );
}

export async function completeSetup(admin, encryptedSecret, code, newPassword, recoveryCodeId = null, ip = null) {
  if (!validateAdminPassword(newPassword)) {
    throw new AppError(422, 'VALIDATION_ERROR', '管理员密码需 12-32 位且同时包含字母和数字', {
      fields: { newPassword: '管理员密码需 12-32 位且同时包含字母和数字' }
    });
  }

  const secret = decryptSecret(encryptedSecret);
  if (!verifyTotp(code, secret)) throw errors.adminTotpInvalid();
  const passwordHash = await hashPassword(newPassword);
  const step = currentTotpStep();
  const codes = generateRecoveryCodes(8);

  await withTransaction(async (connection) => {
    if (recoveryCodeId) {
      const [result] = await connection.execute(
        'UPDATE admin_recovery_codes SET used_at = UTC_TIMESTAMP(3) WHERE id = ? AND admin_id = ? AND used_at IS NULL',
        [recoveryCodeId, admin.id]
      );
      if (!result.affectedRows) throw errors.recoveryUsed();
    }

    await connection.execute(
      `UPDATE admin_users SET
         password_hash = ?, totp_secret_encrypted = ?, totp_enabled = 1,
         must_change_password = 0, status = 'active', last_totp_step = ?,
         failed_attempts = 0, locked_until = NULL, last_login_at = UTC_TIMESTAMP(3)
       WHERE id = ?`,
      [passwordHash, encryptedSecret, step, admin.id]
    );

    await connection.execute('DELETE FROM admin_recovery_codes WHERE admin_id = ?', [admin.id]);
    for (const codeValue of codes) {
      await connection.execute(
        'INSERT INTO admin_recovery_codes (admin_id, code_hash) VALUES (?, ?)',
        [admin.id, hashRecoveryCode(codeValue)]
      );
    }

    await writeAudit(connection, {
      adminId: admin.id,
      action: recoveryCodeId ? 'admin.recovery_reset' : 'admin.setup',
      targetType: 'admin',
      targetId: admin.id,
      detail: { recoveryCodeId },
      ip
    });
  });

  return codes;
}

export async function verifyRecoveryCode(username, code, ip = null) {
  const admin = await findAdminByUsername(String(username || '').trim());
  if (!admin || admin.status === 'disabled') throw errors.recoveryInvalid();

  const rows = await query(
    'SELECT id, code_hash FROM admin_recovery_codes WHERE admin_id = ? AND used_at IS NULL',
    [admin.id]
  );
  const hash = hashRecoveryCode(code);
  const match = rows.find((row) => safeEqual(row.code_hash, hash));
  if (!match) throw errors.recoveryInvalid();

  await pool.execute(
    `INSERT INTO audit_logs (admin_id, action, target_type, target_id, detail, ip)
     VALUES (?, 'admin.recovery_verify', 'admin', ?, ?, ?)`,
    [admin.id, admin.id, JSON.stringify({ recoveryCodeId: match.id }), ip]
  );
  return { admin, recoveryCodeId: match.id };
}

export async function changeAdminPassword(adminId, currentPassword, newPassword, currentSessionId, ip = null) {
  const admin = await queryOne('SELECT * FROM admin_users WHERE id = ?', [adminId]);
  if (!admin) throw errors.unauthenticated();

  const currentOk = await verifyPassword(admin.password_hash, String(currentPassword || ''));
  if (!currentOk) {
    throw new AppError(422, 'VALIDATION_ERROR', '当前密码不正确', {
      fields: { currentPassword: '当前密码不正确' }
    });
  }
  if (currentPassword === newPassword) {
    throw new AppError(422, 'VALIDATION_ERROR', '新密码不能与当前密码相同', {
      fields: { newPassword: '新密码不能与当前密码相同' }
    });
  }
  if (!validateAdminPassword(newPassword)) {
    throw new AppError(422, 'VALIDATION_ERROR', '管理员密码需 12-32 位且同时包含字母和数字', {
      fields: { newPassword: '管理员密码需 12-32 位且同时包含字母和数字' }
    });
  }

  const passwordHash = await hashPassword(newPassword);
  await query('UPDATE admin_users SET password_hash = ? WHERE id = ?', [passwordHash, adminId]);
  await query(
    'DELETE FROM admin_sessions WHERE admin_id = ? AND id <> ?',
    [adminId, sha256Hex(currentSessionId)]
  );
  await withTransaction(async (connection) => {
    await writeAudit(connection, {
      adminId,
      action: 'admin.change_password',
      targetType: 'admin',
      targetId: adminId,
      ip
    });
  });
}

export async function verifyAdminCredentialsAndTotp(admin, currentPassword, code) {
  const passwordOk = await verifyPassword(admin.password_hash, String(currentPassword || ''));
  if (!passwordOk) {
    throw new AppError(422, 'VALIDATION_ERROR', '当前密码不正确', {
      fields: { currentPassword: '当前密码不正确' }
    });
  }
  await verifyAdminTotp(admin, code);
}

export async function completeRebind(adminId, encryptedSecret, code, ip = null) {
  const secret = decryptSecret(encryptedSecret);
  if (!verifyTotp(code, secret)) throw errors.adminTotpInvalid();
  const step = currentTotpStep();
  await withTransaction(async (connection) => {
    await connection.execute(
      'UPDATE admin_users SET totp_secret_encrypted = ?, totp_enabled = 1, last_totp_step = ? WHERE id = ?',
      [encryptedSecret, step, adminId]
    );
    await writeAudit(connection, {
      adminId,
      action: 'admin.rebind_totp',
      targetType: 'admin',
      targetId: adminId,
      ip
    });
  });
}

export async function regenerateRecoveryCodes(adminId, code, ip = null) {
  const admin = await queryOne('SELECT * FROM admin_users WHERE id = ?', [adminId]);
  if (!admin) throw errors.unauthenticated();
  await verifyAdminTotp(admin, code);

  const codes = generateRecoveryCodes(8);
  await withTransaction(async (connection) => {
    await connection.execute('DELETE FROM admin_recovery_codes WHERE admin_id = ?', [adminId]);
    for (const codeValue of codes) {
      await connection.execute(
        'INSERT INTO admin_recovery_codes (admin_id, code_hash) VALUES (?, ?)',
        [adminId, hashRecoveryCode(codeValue)]
      );
    }
    await writeAudit(connection, {
      adminId,
      action: 'admin.regenerate_recovery_codes',
      targetType: 'admin',
      targetId: adminId,
      ip
    });
  });
  return codes;
}
