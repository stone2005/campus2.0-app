import session from 'express-session';
import { pool } from '../db/pool.js';
import { sha256Hex } from '../utils/crypto.js';

export class MysqlSessionStore extends session.Store {
  constructor({ table, subjectField, subjectColumn, extraFields = [], defaultMaxAgeMs }) {
    super();
    this.table = table;
    this.subjectField = subjectField;
    this.subjectColumn = subjectColumn;
    this.extraFields = extraFields;
    this.defaultMaxAgeMs = defaultMaxAgeMs;
  }

  hash(sid) {
    return sha256Hex(sid);
  }

  get(sid, callback) {
    const key = this.hash(sid);
    pool.execute(
      `SELECT data, expires_at FROM ${this.table} WHERE id = ? AND expires_at > UTC_TIMESTAMP(3)`,
      [key]
    ).then(([rows]) => {
      if (!rows.length) return callback(null, null);
      try {
        const raw = rows[0].data;
        return callback(null, typeof raw === 'string' ? JSON.parse(raw) : raw);
      } catch (error) {
        return callback(error);
      }
    }).catch((error) => callback(error));
  }

  set(sid, value, callback) {
    const key = this.hash(sid);
    const subjectId = value[this.subjectField];
    if (!subjectId) return callback(new Error(`session missing ${this.subjectField}`));

    const cookieExpires = value.cookie?.expires;
    const expires = cookieExpires
      ? new Date(cookieExpires)
      : new Date(Date.now() + this.defaultMaxAgeMs);

    const columns = ['id', this.subjectColumn, ...this.extraFields.map((item) => item.column), 'data', 'expires_at', 'last_seen_at'];
    const values = [
      key,
      subjectId,
      ...this.extraFields.map((item) => value[item.field] ?? null),
      JSON.stringify(value),
      expires,
      new Date()
    ];
    const placeholders = columns.map(() => '?').join(', ');
    const updates = columns.slice(1).map((column) => `${column} = VALUES(${column})`).join(', ');

    pool.execute(
      `INSERT INTO ${this.table} (${columns.join(', ')}) VALUES (${placeholders})
       ON DUPLICATE KEY UPDATE ${updates}`,
      values
    ).then(() => callback(null)).catch((error) => callback(error));
  }

  touch(sid, value, callback) {
    const key = this.hash(sid);
    const cookieExpires = value.cookie?.expires;
    const expires = cookieExpires
      ? new Date(cookieExpires)
      : new Date(Date.now() + this.defaultMaxAgeMs);
    pool.execute(
      `UPDATE ${this.table} SET expires_at = ?, last_seen_at = UTC_TIMESTAMP(3) WHERE id = ?`,
      [expires, key]
    ).then(() => callback(null)).catch((error) => callback(error));
  }

  destroy(sid, callback) {
    pool.execute(`DELETE FROM ${this.table} WHERE id = ?`, [this.hash(sid)])
      .then(() => callback(null))
      .catch((error) => callback(error));
  }

  clear(callback) {
    pool.execute(`DELETE FROM ${this.table}`)
      .then(() => callback(null))
      .catch((error) => callback(error));
  }

  length(callback) {
    pool.execute(`SELECT COUNT(*) AS total FROM ${this.table} WHERE expires_at > UTC_TIMESTAMP(3)`)
      .then(([rows]) => callback(null, Number(rows[0].total || 0)))
      .catch((error) => callback(error));
  }
}
