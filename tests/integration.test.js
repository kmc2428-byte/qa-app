// 実DB・実HTTPで検証する。アプリ用DBの誤使用を防ぐため専用URLを必須にする。
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { fork } = require('node:child_process');
const { once } = require('node:events');
const fs = require('node:fs/promises');
const path = require('node:path');
const { Pool } = require('pg');
const root = path.join(__dirname, '..');
const url = process.env.TEST_DATABASE_URL;
if (!url || !new URL(url).pathname.endsWith('_test')) throw new Error('末尾が_testの専用DBをTEST_DATABASE_URLに指定してください。');
const pool = new Pool({ connectionString: url, connectionTimeoutMillis: 10000 });
let child, base;
async function start(extraEnv = {}) {
  child = fork(path.join(root, 'app.js'), [], { cwd: root, silent: true, env: {
    ...process.env, DATABASE_URL: url, NODE_ENV: 'development', TRUST_PROXY: '0', PORT: '0',
    SESSION_SECRET: 'integration-test-secret-only-01234567890123456789', ...extraEnv
  }});
  child.stderr.on('data', (chunk) => process.stderr.write(chunk));
  const message = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('サーバー起動待ちが30秒を超えました。')), 30000);
    child.once('message', (message) => { clearTimeout(timer); resolve(message); });
    child.once('exit', (code) => { clearTimeout(timer); reject(new Error('サーバー起動失敗: ' + code)); });
  });
  base = 'http://127.0.0.1:' + message.port;
}
async function stop() {
  if (!child || child.exitCode !== null) return;
  const exited = once(child, 'exit'); child.kill('SIGTERM'); await exited;
}
function client() {
  return { cookie: '', token: '', async request(route, data, tokenOverride) {
    const headers = {};
    if (this.cookie) headers.Cookie = this.cookie;
    const options = { redirect: 'manual', headers };
    if (data !== undefined) {
      options.method = 'POST'; headers['Content-Type'] = 'application/x-www-form-urlencoded';
      options.body = new URLSearchParams({ ...data, _csrf: tokenOverride === undefined ? this.token : tokenOverride });
    }
    const response = await fetch(base + route, options);
    const cookie = response.headers.getSetCookie().find((value) => value.startsWith('qa.sid='));
    if (cookie) this.cookie = cookie.split(';')[0];
    const html = await response.text();
    const token = html.match(/name="_csrf" value="([a-f0-9]+)"/);
    if (token) this.token = token[1];
    return { status: response.status, html, location: response.headers.get('location'), cookie };
  }};
}
test('実PostgreSQL・HTTP統合テスト', { timeout: 180000 }, async (t) => {
  await pool.query(await fs.readFile(path.join(root, 'schema.sql'), 'utf8'));
  const prefix = 'test' + Date.now();
  const alice = client(), bob = client(), guest = client();
  let q1, q2, a1, a2, a3, aliceId;
  t.after(async () => {
    await stop();
    await pool.query('DELETE FROM questions WHERE user_id IN (SELECT id FROM users WHERE username IN ($1,$2))', [prefix+'a',prefix+'b']);
    await pool.query('DELETE FROM users WHERE username IN ($1,$2)', [prefix+'a',prefix+'b']);
    await pool.end();
  });
  await start();
  await t.test('A: 登録・重複拒否・ハッシュ・ログイン・Session ID再生成', async () => {
    for (const [user, suffix] of [[alice,'a'],[bob,'b']]) {
      assert.equal((await user.request('/register')).status,200);
      assert.equal((await user.request('/register',{username:prefix+suffix,password:'password123'})).status,303);
      assert.equal((await user.request('/register',{username:prefix+suffix,password:'password123'})).status,409);
      await user.request('/login');
      const oldCookie = user.cookie;
      assert.equal((await user.request('/login',{username:prefix+suffix,password:'wrong'})).status,401);
      assert.equal((await user.request('/login',{username:prefix+suffix,password:'password123'})).status,303);
      assert.notEqual(user.cookie, oldCookie);
      assert.match((await user.request('/')).html,new RegExp(prefix+suffix));
    }
    const user = (await pool.query('SELECT * FROM users WHERE username=$1',[prefix+'a'])).rows[0];
    aliceId = user.id; assert.match(user.password_hash,/^\$2[aby]\$/); assert.notEqual(user.password_hash,'password123');
  });
  await t.test('基本①⑦: 質問登録・カテゴリ・空白/不正カテゴリ/長さ拒否', async () => {
    await alice.request('/questions/new');
    for (const values of [{title:' ',content:'a',category:'授業'}, {title:'a',content:' ',category:'授業'}, {title:'a',content:'a',category:'不正'}, {title:'x'.repeat(121),content:'a',category:'授業'}]) {
      assert.equal((await alice.request('/questions',values)).status,400);
    }
    const response = await alice.request('/questions',{title:prefix+' 配列の質問',content:'本文検索の目印 <script>alert(1)</script>',category:'授業',user_id:'9999'});
    assert.equal(response.status,303); q1 = Number(response.location.split('/').pop());
    const question = (await pool.query('SELECT * FROM questions WHERE id=$1',[q1])).rows[0];
    assert.equal(question.user_id,aliceId); assert.equal(question.category,'授業'); assert.equal(question.is_resolved,false);
    const second = await alice.request('/questions',{title:prefix+' 別の質問',content:'課外活動の疑問',category:'課外活動'});
    q2 = Number(second.location.split('/').pop());
  });
  await t.test('基本②⑦: 新着順・詳細・不存在/不正ID・XSSエスケープ', async () => {
    const list = await guest.request('/?q='+prefix);
    assert.equal(list.status,200); assert.ok(list.html.indexOf('/questions/'+q2) < list.html.indexOf('/questions/'+q1));
    const detail = await guest.request('/questions/'+q1);
    assert.match(detail.html,/&lt;script&gt;/); assert.ok(!detail.html.includes('<script>alert(1)</script>'));
    assert.equal((await guest.request('/questions/2147483647')).status,404);
    for (const id of ['abc','-1','0','1x','99999999999999999999']) assert.equal((await guest.request('/questions/'+id)).status,400);
  });
  await t.test('基本③・B: 編集・他人と未ログインの直接操作拒否', async () => {
    // 未ログイン時も有効なCSRFトークンで送り、認証チェックを個別に検証する。
    await guest.request('/login');
    assert.equal((await guest.request('/questions',{title:'a',content:'b',category:'授業'})).status,401);
    for (const route of ['edit','delete','status','best-answer']) {
      assert.equal((await bob.request('/questions/'+q1+'/'+route,{title:'hack',content:'hack',category:'授業',is_resolved:'true',answer_id:''})).status,403);
    }
    assert.equal((await bob.request('/questions/'+q1+'/edit')).status,403);
    assert.equal((await alice.request('/questions/'+q1+'/edit')).status,200);
    assert.equal((await alice.request('/questions/'+q1+'/edit',{title:prefix+' 更新タイトル',content:'本文検索の目印 100%_一致',category:'その他'})).status,303);
    const row = (await pool.query('SELECT * FROM questions WHERE id=$1',[q1])).rows[0];
    assert.equal(row.title,prefix+' 更新タイトル'); assert.equal(row.category,'その他');
    assert.match((await alice.request('/questions/'+q1)).html,/data-confirm="質問とすべての回答を削除/);
  });
  await t.test('基本④: 複数回答・対応質問のみ・入力検証・権限', async () => {
    assert.equal((await guest.request('/answers/question/'+q1,{content:'x'})).status,401);
    assert.equal((await bob.request('/answers/question/'+q1,{content:' '})).status,400);
    assert.equal((await bob.request('/answers/question/2147483647',{content:'x'})).status,404);
    for (const [q,content] of [[q1,'回答1'],[q1,'回答2'],[q2,'別質問だけの回答']]) assert.equal((await bob.request('/answers/question/'+q,{content})).status,303);
    const rows = (await pool.query('SELECT id FROM answers WHERE question_id IN ($1,$2) ORDER BY id',[q1,q2])).rows;
    [a1,a2,a3] = rows.map(row=>row.id);
    const detail = (await alice.request('/questions/'+q1)).html;
    assert.match(detail,/回答1/); assert.match(detail,/回答2/); assert.ok(!detail.includes('別質問だけの回答'));
    assert.equal((await alice.request('/answers/'+a1+'/delete',{})).status,403);
  });
  await t.test('C・G: ベストアンサー設定/変更/解除・別質問拒否・解決状態独立', async () => {
    for (const id of [a1,a2,'']) {
      assert.equal((await alice.request('/questions/'+q1+'/best-answer',{answer_id:String(id)})).status,303);
      const row = (await pool.query('SELECT * FROM questions WHERE id=$1',[q1])).rows[0];
      assert.equal(row.best_answer_id,id===''?null:id); assert.equal(row.is_resolved,false);
    }
    assert.equal((await alice.request('/questions/'+q1+'/best-answer',{answer_id:String(a3)})).status,400);
    await assert.rejects(pool.query('UPDATE questions SET best_answer_id=$1 WHERE id=$2',[a3,q1]),{code:'23503'});
    await alice.request('/questions/'+q1+'/best-answer',{answer_id:String(a1)});
    assert.match((await alice.request('/questions/'+q1)).html,/✓ ベストアンサー/);
    for (const state of ['true','false','true']) {
      assert.equal((await alice.request('/questions/'+q1+'/status',{is_resolved:state})).status,303);
      const row = (await pool.query('SELECT * FROM questions WHERE id=$1',[q1])).rows[0];
      assert.equal(row.is_resolved,state==='true'); assert.equal(row.best_answer_id,a1);
    }
    assert.equal((await alice.request('/questions/'+q1+'/status',{is_resolved:'bad'})).status,400);
    assert.match((await guest.request('/questions/'+q1)).html,/解決済み/);
  });
  await t.test('基本⑤・E: タイトル/本文検索・カテゴリ・状態・件数順・条件併用', async () => {
    for(const query of ['q='+encodeURIComponent('更新タイトル'),'q='+encodeURIComponent('本文検索の目印'),'q='+encodeURIComponent('100%_一致')]) {
      const page = (await guest.request('/?'+query)).html;
      assert.ok(page.includes('/questions/'+q1)); assert.ok(!page.includes('/questions/'+q2));
    }
    const combined = (await guest.request('/?'+new URLSearchParams({q:prefix,category:'その他',status:'resolved',sort:'answers'}))).html;
    assert.ok(combined.includes('/questions/'+q1)); assert.ok(!combined.includes('/questions/'+q2));
    const list = (await guest.request('/?q='+prefix+'&sort=answers')).html;
    assert.ok(list.indexOf('/questions/'+q1)<list.indexOf('/questions/'+q2));
    const unresolved = (await guest.request('/?q='+prefix+'&status=unresolved')).html;
    assert.ok(!unresolved.includes('/questions/'+q1)); assert.ok(unresolved.includes('/questions/'+q2));
    assert.match((await guest.request('/?q=doesnotexist'+prefix)).html,/質問が見つかりませんでした/);
    assert.match((await guest.request('/?q='+encodeURIComponent("' OR 1=1 --"))).html,/質問が見つかりませんでした/);
    assert.equal((await guest.request('/?sort=DROP')).status,400);
    assert.equal((await guest.request('/?category=bad')).status,400);
  });
  await t.test('入力上限: 日本語10000文字の質問作成・編集・回答と超過拒否', async () => {
    const longText = 'あ'.repeat(9998) + '\n終';
    const formText = longText.replace('\n', '\r\n'); // ブラウザはフォームの改行をCRLFで送る。
    const response = await alice.request('/questions', {title: prefix+' 長文', content: formText, category:'授業'});
    assert.equal(response.status,303);
    const id = Number(response.location.split('/').pop());
    assert.equal((await pool.query('SELECT content FROM questions WHERE id=$1',[id])).rows[0].content,longText);
    assert.equal((await alice.request('/questions/'+id+'/edit',{title:prefix+' 長文変更',content:'漢'.repeat(10000),category:'その他'})).status,303);
    assert.equal((await pool.query('SELECT content FROM questions WHERE id=$1',[id])).rows[0].content,'漢'.repeat(10000));
    assert.equal((await bob.request('/answers/question/'+id,{content:formText})).status,303);
    assert.equal((await pool.query('SELECT content FROM answers WHERE question_id=$1',[id])).rows[0].content,longText);
    assert.equal((await alice.request('/questions',{title:'超過',content:longText+'あ',category:'授業'})).status,400);
    assert.equal((await alice.request('/questions/'+id+'/edit',{title:'超過',content:longText+'あ',category:'授業'})).status,400);
    assert.equal((await bob.request('/answers/question/'+id,{content:longText+'あ'})).status,400);
    await alice.request('/questions/'+id+'/delete',{});
  });
  await t.test('再初期化・アイドル後の再接続・連続閲覧', async () => {
    await pool.query(await fs.readFile(path.join(root, 'schema.sql'), 'utf8'));
    assert.equal((await pool.query('SELECT id FROM questions WHERE id=$1',[q1])).rowCount,1);
    // pgのアイドル接続解放（標準10秒）の後に接続を作り直せるか確認する。
    await new Promise(resolve => setTimeout(resolve,11000));
    const responses = await Promise.all(Array.from({length:20},()=>fetch(base+'/questions/'+q1)));
    for (const response of responses) { assert.equal(response.status,200); await response.text(); }
  });
  await t.test('安全対策: CSRF・Cookie・静的資産・巨大入力', async () => {
    assert.equal((await alice.request('/questions/'+q1+'/delete',{},'')).status,403);
    assert.equal((await alice.request('/questions/'+q1+'/delete',{},'あ'.repeat(64))).status,403);
    assert.equal((await alice.request('/questions',{content:'x'.repeat(300000)})).status,413);
    const fresh = client(); const response = await fresh.request('/login');
    assert.match(response.cookie,/HttpOnly/i); assert.match(response.cookie,/SameSite=Lax/i);
    assert.equal((await fresh.request('/stylesheets/style.css')).status,200);
    assert.equal((await fresh.request('/main.js')).status,200);
  });
  await t.test('基本⑥・A: サーバープロセス再起動後のDB/Session保持', async () => {
    await stop(); await start();
    const page = await alice.request('/questions/'+q1);
    assert.equal(page.status,200); assert.match(page.html,new RegExp(prefix+'a'));
    assert.ok(page.html.includes('/questions/'+q1+'/edit'));
    const row = (await pool.query('SELECT * FROM questions WHERE id=$1',[q1])).rows[0];
    assert.equal(row.best_answer_id,a1); assert.equal(row.is_resolved,true);
  });
  await t.test('基本③④・C: 回答削除・ベスト解除・0件回答表示・CASCADE', async () => {
    assert.equal((await bob.request('/answers/'+a1+'/delete',{})).status,303);
    assert.equal((await pool.query('SELECT best_answer_id FROM questions WHERE id=$1',[q1])).rows[0].best_answer_id,null);
    assert.equal((await bob.request('/answers/'+a3+'/delete',{})).status,303);
    const list = (await guest.request('/?q='+prefix+'&sort=answers')).html;
    assert.ok(list.includes('/questions/'+q2)); assert.match(list,/<strong>0<\/strong>/);
    await alice.request('/questions/'+q1+'/best-answer',{answer_id:String(a2)});
    assert.equal((await alice.request('/questions/'+q1+'/delete',{})).status,303);
    assert.equal((await pool.query('SELECT * FROM answers WHERE question_id=$1',[q1])).rowCount,0);
    assert.equal((await guest.request('/questions/'+q1)).status,404);
  });
  await t.test('本番設定: HTTPSプロキシ配下のSecure Cookie', async () => {
    await stop(); await start({NODE_ENV:'production',TRUST_PROXY:'1'});
    const response = await fetch(base+'/login',{headers:{'X-Forwarded-Proto':'https'}});
    assert.equal(response.status,200); await response.text();
    const cookie = response.headers.getSetCookie().join(';');
    assert.match(cookie,/; Secure/i); assert.match(cookie,/HttpOnly/i); assert.match(cookie,/SameSite=Lax/i);
    await stop(); await start();
  });
  await t.test('A: ログアウト後の変更拒否', async () => {
    assert.equal((await alice.request('/logout',{})).status,303);
    await alice.request('/login');
    assert.equal((await alice.request('/questions/'+q2+'/delete',{})).status,401);
  });
});

test('DB停止時は診断ログを出しHTTP待受前に終了する', {timeout:30000}, async () => {
  const processWithBadDb = fork(path.join(root,'app.js'), [], {cwd:root, silent:true, env:{
    ...process.env, DATABASE_URL:'postgresql://qa_local@127.0.0.1:1/unavailable_test',
    SESSION_SECRET:'test-secret-not-a-real-credential-0123456789', PORT:'0', NODE_ENV:'development'
  }});
  let logs = ''; let listening = false;
  processWithBadDb.stderr.on('data', chunk => { logs += chunk.toString(); });
  processWithBadDb.on('message', () => { listening = true; });
  const [code] = await once(processWithBadDb,'exit');
  assert.equal(code,1); assert.equal(listening,false);
  assert.match(logs,/startup_database_failed/);
  assert.ok(!logs.includes('postgresql://'));
  assert.ok(!logs.includes('test-secret-not-a-real-credential'));
});
