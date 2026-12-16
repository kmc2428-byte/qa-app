require('dotenv').config({ quiet: true });
const { Pool } = require('pg');
if (!process.env.DATABASE_URL) throw new Error('DATABASE_URLを設定してください。');
// PostgreSQL接続プールの作成
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_SSL === 'true' ? { rejectUnauthorized: true } : undefined,
  max: 10,
  connectionTimeoutMillis: 5000,
  statement_timeout: 10000
});
pool.on('error', (err) => console.error(JSON.stringify({ event: 'idle_database_error',
  time: new Date().toISOString(), code: err.code, name: err.name,
  timeout: /timeout|timed out/i.test(err.message || '') })));
// 接続プールの公開
module.exports = pool;
