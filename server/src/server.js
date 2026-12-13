import fs from 'node:fs/promises';
import app from './app.js';
import { config } from './config/env.js';
import { pool } from './db/pool.js';

async function main() {
  await fs.mkdir(config.uploadDir, { recursive: true });
  await pool.query('SELECT 1');

  const server = app.listen(config.port, '127.0.0.1', () => {
    console.log(`campus2 server listening on http://127.0.0.1:${config.port}`);
    console.log(`env=${config.nodeEnv} db=${config.db.host}:${config.db.port}/${config.db.database}`);
  });

  const shutdown = () => {
    server.close(() => {
      pool.end().finally(() => process.exit(0));
    });
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
