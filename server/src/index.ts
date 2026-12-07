// ===== Точка входа PRM Service API =====
import { createServer } from 'node:http';
import { openDb } from './db.js';
import { handleApi } from './api.js';

const port = parseInt(process.env.PORT || '8080', 10);
const host = process.env.HOST || '127.0.0.1';
const dbFile = process.env.DB_FILE || './data/prm.db';
const cookieSecure = process.env.COOKIE_SECURE === '1';

const db = openDb(dbFile);

const server = createServer((req, res) => {
  void handleApi(req, res, db, cookieSecure);
});

server.listen(port, host, () => {
  console.log(`PRM Service API: http://${host}:${port} (db: ${dbFile})`);
});

for (const sig of ['SIGINT', 'SIGTERM'] as const) {
  process.on(sig, () => {
    server.close(() => process.exit(0));
  });
}
