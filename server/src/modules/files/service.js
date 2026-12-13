import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileTypeFromBuffer } from 'file-type';
import { config } from '../../config/env.js';
import { pool } from '../../db/pool.js';
import { errors } from '../../utils/errors.js';

const EXAM_TYPES = {
  pdf: 'application/pdf',
  jpg: 'image/jpeg',
  png: 'image/png'
};
const ICON_TYPES = {
  jpg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp'
};

const LIMITS = {
  exam: 20 * 1024 * 1024,
  app_icon: 200 * 1024
};

function contentDisposition(name, inline) {
  const fallback = String(name || 'file').replace(/[^\x20-\x7E]/g, '_').replace(/["\\]/g, '_');
  return `${inline ? 'inline' : 'attachment'}; filename="${fallback}"; filename*=UTF-8''${encodeURIComponent(name || 'file')}`;
}

export async function saveUploadedFile(connection, {
  buffer,
  originalName,
  purpose,
  schoolId,
  userId = null,
  adminId = null
}) {
  if (!buffer || !buffer.length) throw errors.fileType();
  const limit = LIMITS[purpose];
  if (!limit) throw errors.fileType();
  if (buffer.length > limit) throw errors.fileTooLarge();

  const detected = await fileTypeFromBuffer(buffer);
  if (!detected) throw errors.fileType();
  const allowed = purpose === 'exam' ? EXAM_TYPES : ICON_TYPES;
  const mimeType = allowed[detected.ext];
  if (!mimeType) throw errors.fileType();

  const storageKey = `${crypto.randomUUID()}.${detected.ext}`;
  const absolutePath = path.join(config.uploadDir, storageKey);
  await fs.mkdir(config.uploadDir, { recursive: true });
  await fs.writeFile(absolutePath, buffer);

  const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');
  try {
    const [result] = await connection.execute(
      `INSERT INTO files
        (school_id, uploader_user_id, uploader_admin_id, purpose, original_name,
         storage_key, mime_type, size_bytes, sha256)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        schoolId,
        userId,
        adminId,
        purpose,
        String(originalName || 'file').slice(0, 255),
        storageKey,
        mimeType,
        buffer.length,
        sha256
      ]
    );
    return { id: result.insertId, storageKey, mimeType, sizeBytes: buffer.length, originalName };
  } catch (error) {
    await fs.unlink(absolutePath).catch(() => {});
    throw error;
  }
}

export async function getFile(connection, fileId) {
  const executor = connection || pool;
  const [rows] = await executor.execute('SELECT * FROM files WHERE id = ?', [fileId]);
  return rows[0] || null;
}

export function sendStoredFile(res, file, { inline = false } = {}) {
  if (!file) {
    res.status(404).end();
    return;
  }
  const root = path.resolve(config.uploadDir);
  const absolutePath = path.resolve(root, file.storage_key);
  if (!absolutePath.startsWith(`${root}${path.sep}`)) {
    res.status(404).end();
    return;
  }

  res.setHeader('Content-Type', file.mime_type);
  res.setHeader('Content-Disposition', contentDisposition(file.original_name, inline));

  if (config.useXAccel) {
    res.setHeader('X-Accel-Redirect', `/__files/${file.storage_key}`);
    res.status(200).end();
    return;
  }

  res.sendFile(absolutePath, (error) => {
    if (error && !res.headersSent) res.status(404).end();
  });
}
