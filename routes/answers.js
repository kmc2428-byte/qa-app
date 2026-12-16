const express = require('express');
const pool = require('../db');
const { requireLogin, checkId, text, errorPage } = require('../request-helpers');
const router = express.Router();
router.post('/question/:id', requireLogin, checkId, async (req, res, next) => {
  const content = text(req.body.content);
  if (!content || content.length > 10000) return errorPage(res, 400, '回答は1〜10000文字で入力してください。');
  try {
    const result = await pool.query(`INSERT INTO answers (question_id, user_id, content)
      SELECT id, $2, $3 FROM questions WHERE id = $1 RETURNING id`, [req.params.id, req.session.user.id, content]);
    if (!result.rowCount) return errorPage(res, 404, '質問が見つかりません。');
    res.redirect(303, '/questions/' + req.params.id);
  } catch (err) {
    if (err.code === '23503') return errorPage(res, 404, '質問が見つかりません。');
    next(err);
  }
});
router.post('/:id/delete', requireLogin, checkId, async (req, res, next) => {
  try {
    const result = await pool.query('SELECT * FROM answers WHERE id = $1', [req.params.id]);
    const answer = result.rows[0];
    if (!answer) return errorPage(res, 404, '回答が見つかりません。');
    if (answer.user_id !== req.session.user.id) return errorPage(res, 403, '回答者本人だけが削除できます。');
    await pool.query('DELETE FROM answers WHERE id = $1 AND user_id = $2', [req.params.id, req.session.user.id]);
    res.redirect(303, '/questions/' + answer.question_id);
  } catch (err) { next(err); }
});
module.exports = router;
