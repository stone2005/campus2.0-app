export function toIso(value) {
  if (!value) return null;
  if (value instanceof Date) return value.toISOString();
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? String(value) : date.toISOString();
}

export function id(value) {
  return value == null ? null : String(value);
}

export function parseTags(value) {
  if (Array.isArray(value)) return value;
  if (typeof value === 'string') {
    try {
      const parsed = JSON.parse(value);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return value.split(/[,，、]/).map((item) => item.trim()).filter(Boolean);
    }
  }
  return [];
}

export function fileTypeLabel(mimeType) {
  if (mimeType === 'application/pdf') return 'PDF';
  if (mimeType && mimeType.startsWith('image/')) return 'IMG';
  return 'FILE';
}

export function formatUser(row) {
  if (!row) return null;
  return {
    id: id(row.id),
    schoolId: id(row.school_id),
    schoolName: row.school_name ?? null,
    studentId: row.student_id,
    email: row.email,
    nickname: row.nickname,
    degree: row.degree,
    enrollYear: row.enroll_year,
    college: row.college,
    bio: row.bio,
    status: row.status,
    mustChangePassword: Boolean(row.must_change_password),
    rejectReason: row.reject_reason ?? null,
    createdAt: toIso(row.created_at),
    reviewedAt: toIso(row.reviewed_at),
    lastLoginAt: toIso(row.last_login_at)
  };
}

export function formatAdmin(row) {
  if (!row) return null;
  return {
    id: id(row.id),
    username: row.username,
    displayName: row.display_name,
    status: row.status,
    totpEnabled: Boolean(row.totp_enabled),
    mustChangePassword: Boolean(row.must_change_password),
    lastLoginAt: toIso(row.last_login_at)
  };
}

export function formatSchool(row) {
  if (!row) return null;
  return {
    id: id(row.id),
    name: row.name,
    code: row.code,
    status: row.status,
    createdAt: toIso(row.created_at)
  };
}

export function formatApp(row) {
  if (!row) return null;
  return {
    id: id(row.id),
    schoolId: id(row.school_id),
    name: row.name,
    tags: parseTags(row.tags),
    description: row.description,
    iconUrl: row.icon_file_id ? `/api/apps/${id(row.id)}/icon` : null,
    downloadUrl: `/api/apps/${id(row.id)}/download`,
    downloadCount: Number(row.download_count || 0),
    status: row.status,
    createdAt: toIso(row.created_at)
  };
}

export function formatExam(row) {
  if (!row) return null;
  return {
    id: id(row.id),
    schoolId: id(row.school_id),
    title: row.title,
    subject: row.subject,
    semester: row.semester,
    examType: row.exam_type,
    hasAnswer: Boolean(row.has_answer),
    fileType: fileTypeLabel(row.file_mime_type),
    fileId: id(row.file_id),
    uploader: row.uploader_nickname ?? null,
    uploaderId: id(row.uploader_id),
    status: row.status,
    rejectReason: row.reject_reason ?? null,
    downloadCount: Number(row.download_count || 0),
    reviewedAt: toIso(row.reviewed_at),
    createdAt: toIso(row.created_at)
  };
}

export function formatPost(row) {
  if (!row) return null;
  return {
    id: id(row.id),
    schoolId: id(row.school_id),
    section: row.section,
    title: row.title,
    body: row.body,
    author: row.author_nickname ?? null,
    authorId: id(row.author_id),
    status: row.status,
    deleteReason: row.delete_reason ?? null,
    createdAt: toIso(row.created_at)
  };
}

export function formatFile(row) {
  if (!row) return null;
  return {
    id: id(row.id),
    schoolId: id(row.school_id),
    purpose: row.purpose,
    originalName: row.original_name,
    storageKey: row.storage_key,
    mimeType: row.mime_type,
    sizeBytes: Number(row.size_bytes || 0),
    createdAt: toIso(row.created_at)
  };
}
