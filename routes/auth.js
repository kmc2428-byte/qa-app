const express = require('express');
const bcrypt = require('bcrypt');
const pool = require('../db');
const { text, errorPage } = require('../request-helpers');
const router = express.Router();
router.get('/register', (req, res) => res.render('register', { title: 'ユーザー登録', error: '', username: '' }));
router.get('/login', (req, res) => res.render('login', { title: 'ログイン', error: '', username: '' }));
router.post('/register', async (req, res, next) => {
  const username = text(req.body.username);
  const password = req.body.password;
  if (!username || username.length > 30 || typeof password !== 'string' ||
      password.trim().length < 8 || Buffer.byteLength(password, 'utf8') > 72) {
    return res.status(400).render('register', { title: 'ユーザー登録', username,
      error: '名前は1〜30文字、パスワードは8文字以上・UTF-8で72バイト以内で入力してください。' });
  }
  try {
    const hash = await bcrypt.hash(password, 12);
    await pool.query('INSERT INTO users (username, password_hash) VALUES ($1, $2)', [username, hash]);
    res.redirect(303, '/login?registered=1');
  } catch (err) {
    if (err.code === '23505') return res.status(409).render('register', {
      title: 'ユーザー登録', username, error: 'そのユーザー名は既に登録されています。'
    });
    next(err);
  }
});
router.post('/login', async (req, res, next) => {
  const username = text(req.body.username);
  const password = req.body.password;
  try {
    if (!username || username.length > 30 || typeof password !== 'string' || Buffer.byteLength(password) > 72) {
      return res.status(400).render('login', { title: 'ログイン', username, error: '入力内容を確認してください。' });
    }
    const result = await pool.query('SELECT id, username, password_hash FROM users WHERE username = $1', [username]);
    const user = result.rows[0];
    if (!user || !(await bcrypt.compare(password, user.password_hash))) {
      return res.status(401).render('login', { title: 'ログイン', username, error: 'ユーザー名またはパスワードが違います。' });
    }
    // ログイン前のSession IDを破棄し、新しいIDに切り替える。
    req.session.regenerate((err) => {
      if (err) return next(err);
      req.session.user = { id: user.id, username: user.username };
      req.session.save((err) => {
        if (err) return next(err);
        res.redirect(303, '/');
      });
    });
  } catch (err) { next(err); }
});
router.post('/logout', (req, res, next) => {
  req.session.destroy((err) => {
    if (err) return next(err);
    res.clearCookie('qa.sid', { path: '/', httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production' });
    res.redirect(303, '/');
  });
});
module.exports = router;
