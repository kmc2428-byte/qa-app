const fs = require('node:fs/promises');
const path = require('node:path');
const pool = require('../db');
async function initialize() {
  try {
    const sql = await fs.readFile(path.join(__dirname, '../schema.sql'), 'utf8');
    await pool.query(sql);
    console.log('テーブルを初期化しました（既存データは保持）。');
  } catch (err) {
    console.error('初期化失敗:', err.code || err.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}
initialize();
