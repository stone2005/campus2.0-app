export async function writeAudit(connection, {
  adminId,
  schoolId = null,
  action,
  targetType,
  targetId = null,
  detail = null,
  ip = null
}) {
  await connection.execute(
    `INSERT INTO audit_logs
      (admin_id, school_id, action, target_type, target_id, detail, ip)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [
      adminId,
      schoolId,
      action,
      targetType,
      targetId,
      detail == null ? null : JSON.stringify(detail),
      ip
    ]
  );
}
