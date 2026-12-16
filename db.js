require('dotenv').config({ quiet: true });
const { Pool } = require('pg');
if (!process.env.DATABASE_URL) throw new Error('DATABASE_URLを設定してください。');
// Vercelのビルド時も、授業用のNeon以外には接続しない。
const onVercel = process.env.VERCEL === '1';
if (onVercel && !new URL(process.env.DATABASE_URL).hostname.endsWith('.neon.tech')) {
  throw new Error('Vercelには専用のNeon接続先を設定してください。');
}
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_SSL === 'true' ? { rejectUnauthorized: true } : undefined,
  max: onVercel ? 3 : 10,
  connectionTimeoutMillis: onVercel ? 15000 : 5000,
  statement_timeout: 10000
});
pool.on('error', (err) => console.error(JSON.stringify({ event: 'idle_database_error',
  time: new Date().toISOString(), code: err.code, name: err.name,
  timeout: /timeout|timed out/i.test(err.message || '') })));
module.exports = pool;
