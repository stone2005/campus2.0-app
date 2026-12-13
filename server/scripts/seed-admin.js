import mysql from 'mysql2/promise';
import { config } from '../src/config/env.js';
import { hashPassword } from '../src/utils/password.js';

async function main() {
  if (!config.adminDefaultPassword) {
    throw new Error('ADMIN_DEFAULT_PASSWORD is required to seed admin');
  }

  const connection = await mysql.createConnection({
    host: config.db.host,
    port: config.db.port,
    user: config.db.user,
    password: config.db.password,
    database: config.db.database
  });

  try {
    const [rows] = await connection.query('SELECT id FROM admin_users WHERE username = ?', [config.adminUsername]);
    if (rows.length) {
      console.log(`admin ${config.adminUsername} already exists, skip`);
      return;
    }

    const passwordHash = await hashPassword(config.adminDefaultPassword);
    await connection.query(
      `INSERT INTO admin_users
        (username, display_name, password_hash, totp_enabled, must_change_password, status)
       VALUES (?, ?, ?, 0, 1, 'pending_bind')`,
      [config.adminUsername, config.adminDisplayName, passwordHash]
    );
    console.log(`seeded admin ${config.adminUsername}`);
  } finally {
    await connection.end();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
