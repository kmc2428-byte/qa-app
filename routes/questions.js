const express = require('express');
const pool = require('../db');
const { requireLogin, checkId, validId, errorPage, questionInput, validQuestion } = require('../middleware');
const router = express.Router();
//投稿者本人の確認
async function requireOwner(req, res, next) {
  try {
    //質問IDによる対象取得
    const result = await pool.query('SELECT * FROM questions WHERE id = $1', [req.params.id]);
    if (!result.rows[0]) return errorPage(res, 404, '質問が見つかりません。');
    //投稿者IDの照合
    if (result.rows[0].user_id !== req.session.user.id) return errorPage(res, 403, '質問者本人だけが操作できます。');
    req.question = result.rows[0];
    next();
  } catch (err) { next(err); }
}
//新規投稿画面
router.get('/new', requireLogin, (req, res) => res.render('new', {
  title: '質問する', question: { title: '', content: '', category: '授業' }, error: ''
}));
//質問の新規登録
router.post('/', requireLogin, async (req, res, next) => {
  //フォーム入力値の取得
  const question = questionInput(req.body);
  //入力値の検証
  if (!validQuestion(question)) return res.status(400).render('new', {
    title: '質問する', question, error: 'タイトル（1〜120文字）、内容（1〜10000文字）、カテゴリを確認してください。'
  });
  try {
    //	質問データの登録
    const result = await pool.query(`INSERT INTO questions (user_id, title, content, category)
      VALUES ($1, $2, $3, $4) RETURNING id`,
    //SQLに渡す登録データ
    [req.session.user.id, question.title, question.content, question.category]);
    //投稿後の画面遷移
    res.redirect(303, '/questions/' + result.rows[0].id);
  } catch (err) { next(err); }
});
//質問詳細の取得
router.get('/:id', checkId, async (req, res, next) => {
  try {
    //質問データの取得
    const result = await pool.query(`SELECT q.*, u.username FROM questions q
      JOIN users u ON u.id = q.user_id WHERE q.id = $1`, [req.params.id]);
    if (!result.rows[0]) return errorPage(res, 404, '質問が見つかりません。');
    //関連回答の取得
    const answers = await pool.query(`SELECT a.*, u.username FROM answers a
      JOIN users u ON u.id = a.user_id WHERE a.question_id = $1 ORDER BY a.created_at, a.id`, [req.params.id]);
    //詳細画面の表示
    res.render('question', { title: result.rows[0].title, question: result.rows[0], answers: answers.rows });
  } catch (err) { next(err); }
});
//	質問の編集画面
router.get('/:id/edit', requireLogin, checkId, requireOwner, (req, res) =>
  res.render('edit', { title: '質問を編集', question: req.question, error: '' }));
//質問の更新処理
router.post('/:id/edit', requireLogin, checkId, requireOwner, async (req, res, next) => {
  //変更内容の取得
  const question = questionInput(req.body);
  //更新対象のID
  question.id = req.params.id;
  if (!validQuestion(question)) return res.status(400).render('edit', {
    title: '質問を編集', question, error: 'タイトル（1〜120文字）、内容（1〜10000文字）、カテゴリを確認してください。'
  });
  try {
    //質問データの更新
    //質問IDと投稿者IDで更新対象を指定
    const result = await pool.query(`UPDATE questions SET title = $1, content = $2, category = $3
      WHERE id = $4 AND user_id = $5`, [question.title, question.content, question.category, req.params.id, req.session.user.id]);
    if (!result.rowCount) return errorPage(res, 404, '質問が見つかりません。');
    //更新後の画面遷移
    res.redirect(303, '/questions/' + req.params.id);
  } catch (err) { next(err); }
});
//質問の削除処理
router.post('/:id/delete', requireLogin, checkId, requireOwner, async (req, res, next) => {
  try {
    //質問データの削除
    const result = await pool.query('DELETE FROM questions WHERE id = $1 AND user_id = $2', [req.params.id, req.session.user.id]);
    if (!result.rowCount) return errorPage(res, 404, '質問が見つかりません。');
    //一覧画面へ戻る
    res.redirect(303, '/');
  } catch (err) { next(err); }
});
//解決状態の変更
router.post('/:id/status', requireLogin, checkId, requireOwner, async (req, res, next) => {
  if (!['true', 'false'].includes(req.body.is_resolved)) return errorPage(res, 400, '解決状態が正しくありません。');
  try {
    const result = await pool.query('UPDATE questions SET is_resolved = $1 WHERE id = $2 AND user_id = $3',
      [req.body.is_resolved === 'true', req.params.id, req.session.user.id]);
    if (!result.rowCount) return errorPage(res, 404, '質問が見つかりません。');
    res.redirect(303, '/questions/' + req.params.id);
  } catch (err) { next(err); }
});
//ベストアンサーの設定
router.post('/:id/best-answer', requireLogin, checkId, requireOwner, async (req, res, next) => {
  const answerId = req.body.answer_id;
  if (answerId !== '' && !validId(answerId)) return errorPage(res, 400, '回答IDが正しくありません。');
  try {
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
