const express = require('express');
const pool = require('../db');
const { requireLogin, checkId, validId, errorPage, questionInput, validQuestion } = require('../request-helpers');
const router = express.Router();
// 編集・削除・状態変更の前に、質問の存在と所有者をサーバー側で確認する。
async function requireOwner(req, res, next) {
  try {
    const result = await pool.query('SELECT * FROM questions WHERE id = $1', [req.params.id]);
    if (!result.rows[0]) return errorPage(res, 404, '質問が見つかりません。');
    if (result.rows[0].user_id !== req.session.user.id) return errorPage(res, 403, '質問者本人だけが操作できます。');
    req.question = result.rows[0];
    next();
  } catch (err) { next(err); }
}
router.get('/new', requireLogin, (req, res) => res.render('new', {
  title: '質問する', question: { title: '', content: '', category: '授業' }, error: ''
}));
// Create：フォーム値を検証し、ログイン中のユーザーIDで登録する。
router.post('/', requireLogin, async (req, res, next) => {
  const question = questionInput(req.body);
  if (!validQuestion(question)) return res.status(400).render('new', {
    title: '質問する', question, error: 'タイトル（1〜120文字）、内容（1〜10000文字）、カテゴリを確認してください。'
  });
  try {
    const result = await pool.query(`INSERT INTO questions (user_id, title, content, category)
      VALUES ($1, $2, $3, $4) RETURNING id`,
    [req.session.user.id, question.title, question.content, question.category]);
    res.redirect(303, '/questions/' + result.rows[0].id);
  } catch (err) { next(err); }
});
router.get('/:id', checkId, async (req, res, next) => {
  try {
    const result = await pool.query(`SELECT q.*, u.username FROM questions q
      JOIN users u ON u.id = q.user_id WHERE q.id = $1`, [req.params.id]);
    if (!result.rows[0]) return errorPage(res, 404, '質問が見つかりません。');
    const answers = await pool.query(`SELECT a.*, u.username FROM answers a
      JOIN users u ON u.id = a.user_id WHERE a.question_id = $1 ORDER BY a.created_at, a.id`, [req.params.id]);
    res.render('question', { title: result.rows[0].title, question: result.rows[0], answers: answers.rows });
  } catch (err) { next(err); }
});
router.get('/:id/edit', requireLogin, checkId, requireOwner, (req, res) =>
  res.render('edit', { title: '質問を編集', question: req.question, error: '' }));
// Update：URLのidで対象を決め、WHEREで所有者も再確認して更新する。
router.post('/:id/edit', requireLogin, checkId, requireOwner, async (req, res, next) => {
  const question = questionInput(req.body);
  question.id = req.params.id;
  if (!validQuestion(question)) return res.status(400).render('edit', {
    title: '質問を編集', question, error: 'タイトル（1〜120文字）、内容（1〜10000文字）、カテゴリを確認してください。'
  });
  try {
    const result = await pool.query(`UPDATE questions SET title = $1, content = $2, category = $3
      WHERE id = $4 AND user_id = $5`, [question.title, question.content, question.category, req.params.id, req.session.user.id]);
    if (!result.rowCount) return errorPage(res, 404, '質問が見つかりません。');
    res.redirect(303, '/questions/' + req.params.id);
  } catch (err) { next(err); }
});
// Delete：関連回答の削除はschema.sqlのON DELETE CASCADEに任せる。
router.post('/:id/delete', requireLogin, checkId, requireOwner, async (req, res, next) => {
  try {
    const result = await pool.query('DELETE FROM questions WHERE id = $1 AND user_id = $2', [req.params.id, req.session.user.id]);
    if (!result.rowCount) return errorPage(res, 404, '質問が見つかりません。');
    res.redirect(303, '/');
  } catch (err) { next(err); }
});
router.post('/:id/status', requireLogin, checkId, requireOwner, async (req, res, next) => {
  if (!['true', 'false'].includes(req.body.is_resolved)) return errorPage(res, 400, '解決状態が正しくありません。');
  try {
    const result = await pool.query('UPDATE questions SET is_resolved = $1 WHERE id = $2 AND user_id = $3',
      [req.body.is_resolved === 'true', req.params.id, req.session.user.id]);
    if (!result.rowCount) return errorPage(res, 404, '質問が見つかりません。');
    res.redirect(303, '/questions/' + req.params.id);
  } catch (err) { next(err); }
});
router.post('/:id/best-answer', requireLogin, checkId, requireOwner, async (req, res, next) => {
  const answerId = req.body.answer_id;
  if (answerId !== '' && !validId(answerId)) return errorPage(res, 400, '回答IDが正しくありません。');
  try {
    // EXISTSと複合外部キーで、この質問に属する回答だけを選択できる。
    const result = await pool.query(`UPDATE questions SET best_answer_id = $1
      WHERE id = $2 AND user_id = $3 AND ($1::int IS NULL OR EXISTS
        (SELECT 1 FROM answers WHERE id = $1 AND question_id = $2))`,
    [answerId === '' ? null : answerId, req.params.id, req.session.user.id]);
    if (!result.rowCount) return errorPage(res, 400, 'この質問の回答を指定してください。');
    res.redirect(303, '/questions/' + req.params.id);
  } catch (err) {
    if (err.code === '23503') return errorPage(res, 400, '回答が削除されました。画面を開き直してください。');
    next(err);
  }
});
module.exports = router;
