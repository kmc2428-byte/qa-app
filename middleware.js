const crypto = require('node:crypto');
const categories = ['授業', '課外活動', 'その他'];
function text(value) { return typeof value === 'string' ? value.replace(/\r\n/g, '\n').trim() : ''; }
function validId(value) {
  return typeof value === 'string' && /^[1-9]\d{0,9}$/.test(value) && Number(value) <= 2147483647;
}
function errorPage(res, status, message) {
  return res.status(status).render('error', { title: 'エラー', status, message });
}
//ログイン確認
function requireLogin(req, res, next) {
  if (!req.session.user) return errorPage(res, 401, 'この操作にはログインが必要です。');
  next();
}
//IDの形式確認
function checkId(req, res, next) {
  if (!validId(req.params.id)) return errorPage(res, 400, 'IDの形式が正しくありません。');
  next();
}
//質問フォームの入力値整理
function questionInput(body) {
  return { title: text(body.title), content: text(body.content), category: text(body.category) };
}
//質問データの検証
function validQuestion(data) {
  return data.title.length > 0 && data.title.length <= 120 &&
    data.content.length > 0 && data.content.length <= 10000 && categories.includes(data.category);
}
//CSRF対策
function csrf(req, res, next) {
  if (!req.session.csrfToken) req.session.csrfToken = crypto.randomBytes(32).toString('hex');
  res.locals.csrfToken = req.session.csrfToken;
  if (req.method === 'POST') {
    const token = req.body && req.body._csrf;
    if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token) ||
        !crypto.timingSafeEqual(Buffer.from(token), Buffer.from(req.session.csrfToken))) {
      return errorPage(res, 403, 'フォームの有効期限が切れたか、不正な送信です。画面を開き直してください。');
    }
  }
  next();
}
module.exports = { categories, text, validId, errorPage, requireLogin, checkId, questionInput, validQuestion, csrf };
