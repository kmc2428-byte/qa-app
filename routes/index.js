const express = require('express');
const pool = require('../db');
const { categories, text, errorPage } = require('../request-helpers');
const router = express.Router();
router.get('/', async (req, res, next) => {
  const filters = { q: text(req.query.q), category: text(req.query.category),
    status: text(req.query.status), sort: text(req.query.sort) || 'newest' };
  if (filters.q.length > 200 || (filters.category && !categories.includes(filters.category)) ||
      !['', 'resolved', 'unresolved'].includes(filters.status) || !['newest', 'answers'].includes(filters.sort)) {
    return errorPage(res, 400, '検索条件が正しくありません。');
  }
  // SQLの構造は固定。ユーザーの入力値はすべてプレースホルダーで渡す。
  let orderBy = 'q.created_at DESC, q.id DESC';
  if (filters.sort === 'answers') orderBy = 'answer_count DESC, q.created_at DESC, q.id DESC';
  // % と _ も通常の文字として検索できるようにエスケープする。
  const keyword = '%' + filters.q.replace(/[\\%_]/g, '\\$&') + '%';
  let resolved = null;
  if (filters.status === 'resolved') resolved = true;
  if (filters.status === 'unresolved') resolved = false;
  try {
    const result = await pool.query(`
      SELECT q.*, u.username, COUNT(a.id)::int AS answer_count
      FROM questions q JOIN users u ON q.user_id = u.id
      LEFT JOIN answers a ON a.question_id = q.id
      WHERE (q.title ILIKE $1 OR q.content ILIKE $1)
        AND ($2::text = '' OR q.category = $2)
        AND ($3::boolean IS NULL OR q.is_resolved = $3)
      GROUP BY q.id, u.username ORDER BY ${orderBy}`, [keyword, filters.category, resolved]);
    res.render('index', { title: '質問一覧', questions: result.rows, filters });
  } catch (err) { next(err); }
});
module.exports = router;
