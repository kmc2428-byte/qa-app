require('dotenv').config({ quiet: true });
const express = require('express');
const path = require('node:path');
const session = require('express-session');
const PgSession = require('connect-pg-simple')(session);
const helmet = require('helmet');
const { rateLimit } = require('express-rate-limit');
const pool = require('./db');
const { csrf, categories, errorPage } = require('./request-helpers');
const app = express();
const production = process.env.NODE_ENV === 'production';
if (!process.env.SESSION_SECRET || process.env.SESSION_SECRET.length < 32 ||
    process.env.SESSION_SECRET.startsWith('replace-with')) {
  throw new Error('SESSION_SECRETにはランダムな32文字以上の値を設定してください。');
}
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
// Session読込前のエラー画面でもヘッダーを表示できるようにする。
app.locals.currentUser = null;
app.locals.csrfToken = '';
app.set('trust proxy', process.env.TRUST_PROXY === '1' ? 1 : false);
app.disable('x-powered-by');
app.use(helmet({
  strictTransportSecurity: production ? undefined : false,
  contentSecurityPolicy: { directives: { 'upgrade-insecure-requests': production ? [] : null } }
}));
app.use(express.static(path.join(__dirname, 'public')));
// 日本語10000文字はURLエンコードで約90KBになる。文字数は各ルートで別途検証する。
app.use(express.urlencoded({ extended: false, limit: '256kb', parameterLimit: 20 }));
app.use(session({
  name: 'qa.sid', secret: process.env.SESSION_SECRET,
  store: new PgSession({ pool, tableName: 'session' }),
  resave: false, saveUninitialized: false,
  cookie: { httpOnly: true, secure: production, sameSite: 'lax', maxAge: 86400000 }
}));
app.use((req, res, next) => {
  res.locals.currentUser = req.session.user || null;
  res.locals.categories = categories;
  res.locals.csrfToken = '';
  res.locals.formatDate = (date) => new Date(date).toLocaleString('ja-JP', { timeZone: 'Asia/Tokyo' });
  res.set('Cache-Control', 'no-store');
  next();
});
app.use(csrf);
// 1インスタンス向け。ログイン・登録への総当たりを制限する。
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, limit: 30, standardHeaders: 'draft-8', legacyHeaders: false,
  skip: (req) => req.method !== 'POST',
  handler: (req, res) => errorPage(res, 429, '試行回数が多すぎます。15分後に再試行してください。')
});
app.use(['/login', '/register'], authLimiter);
app.use('/', require('./routes/auth'));
app.use('/', require('./routes/index'));
app.use('/questions', require('./routes/questions'));
app.use('/answers', require('./routes/answers'));
app.use((req, res) => errorPage(res, 404, 'ページが見つかりません。'));
app.use((err, req, res, next) => {
  // パスワード・Cookie・入力本文・接続URLをログに含めない。
  console.error(JSON.stringify({ event: 'request_failed', time: new Date().toISOString(),
    name: err.name, code: err.code, type: err.type, causeCode: err.cause && err.cause.code,
    timeout: /timeout|timed out/i.test(err.message || ''), method: req.method,
    route: req.route ? req.route.path : 'middleware' }));
  if (res.headersSent) return next(err);
  // bodyのサイズ超過なども、内部情報を出さず表示する。
  let status = 500;
  if (err.status === 413) status = 413;
  if (err.status === 400) status = 400;
  if (['ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT', '57P01', '57P03', '53300'].includes(err.code) ||
      /connection.*timeout|timeout.*connect|connection terminated/i.test(err.message || '')) status = 503;
  const messages = { 400: '入力形式が正しくありません。', 413: '入力データが大きすぎます。',
    503: 'データベースに接続できません。時間をおいて再試行してください。',
    500: '処理に失敗しました。時間をおいて再試行してください。' };
  errorPage(res, status, messages[status]);
});
async function start() {
  // DB停止・未初期化のままHTTPサーバーを起動しない。
  try {
    await pool.query('SELECT id FROM users LIMIT 0');
    await pool.query('SELECT id, best_answer_id FROM questions LIMIT 0');
    await pool.query('SELECT id FROM answers LIMIT 0');
    await pool.query('SELECT sid FROM session LIMIT 0');
  } catch (err) {
    console.error(JSON.stringify({ event: 'startup_database_failed', code: err.code,
      name: err.name, causeCode: err.cause && err.cause.code,
      timeout: /timeout|timed out/i.test(err.message || '') }));
    console.error('DBの起動・DATABASE_URL・npm run db:initの実行を確認してください。');
    await pool.end();
    process.exitCode = 1;
    return;
  }
  const server = app.listen(process.env.PORT || 3000, () => {
    console.log('Q&Aアプリ: http://localhost:' + server.address().port);
    if (process.send) process.send({ port: server.address().port });
  });
  const close = () => server.close(() => pool.end().then(() => process.exit(0)));
  process.on('SIGTERM', close);
  process.on('SIGINT', close);
}
if (require.main === module) start();
module.exports = app;
