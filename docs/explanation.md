# コードを理解するためのガイド

この資料は読み上げ原稿ではありません。GitHubで該当ファイルを開き、変数がどこから来て、どこで使われるかを指で追って説明してください。行番号は変更でずれるため、以下のルート宣言とコメントを目印にします。

## 全体の流れ

ブラウザ → app.js → Router → pool.query() → PostgreSQL → res.render() または res.redirect() → ブラウザ。

app.jsでフォーム本文を解析し、Sessionを読み込み、CSRFトークンを検証します。その後routesに処理を振り分けます。SQLは授業と同じくpgのPoolで実行します。EJSはサーバーでHTMLを生成します。

## Create：質問を作る

場所：routes/questions.jsの「Create」コメント直下、`router.post('/')`。

1. views/new.ejsのフォームは`action="/questions" method="post"`です。入力欄はpartials/question-form.ejsにあります。
2. `express.urlencoded()`で解析されたフォーム値が`req.body`に入ります。`questionInput(req.body)`は文字列を取得し、前後の空白を除きます。
3. `validQuestion(question)`がタイトル・本文・カテゴリを検証します。ブラウザのrequiredを外して送信してもサーバーで拒否できます。
4. `requireLogin`でログイン済みか確認します。投稿者IDはフォームから信用せず、`req.session.user.id`から取得します。
5. `INSERT INTO questions (user_id, title, content, category) VALUES ($1, $2, $3, $4) RETURNING id`を実行します。
6. 値の配列の1番目が$1、2番目が$2です。SQL本文と値を別に送るため、入力にSQLが含まれても命令になりません。
7. `RETURNING id`で作った質問IDを受け取り、`res.redirect(303, '/questions/' + result.rows[0].id)`で詳細へ移動します。POST後にGETへ切り替え、再読み込みによる二重投稿を避けます。

新規投稿の解決状態はschema.sqlの`DEFAULT false`で未解決になります。日時もDB側のデフォルトで保存されます。

## Update：質問を編集する

場所：routes/questions.jsの`router.get('/:id/edit')`と「Update」直下の`router.post('/:id/edit')`。

- `/questions/12/edit`の12が`req.params.id`です。`checkId`は正の整数の形式と範囲を確認します。
- `requireOwner`が`SELECT * FROM questions WHERE id = $1`で対象を読みます。存在しなければ404、`user_id !== req.session.user.id`なら403です。
- GETは既存の質問をviews/edit.ejsに渡します。フォームの値を変更するとPOSTが送られます。
- POSTで`req.body`から新しい内容を取得して再検証します。
- `UPDATE questions SET title = $1, content = $2, category = $3 WHERE id = $4 AND user_id = $5`で保存します。WHEREは「どの質問を、誰が」更新できるかを限定します。
- 更新後に詳細ページへリダイレクトします。質問IDは変わりません。

考えてみよう：WHEREを忘れると何が起きるでしょうか。画面に編集ボタンを出さないだけでは、なぜ不十分でしょうか。

## Delete：質問を削除する

場所：views/question.ejsの削除フォーム、public/main.js、routes/questions.jsの「Delete」直下、schema.sql。

1. 削除フォームは`POST /questions/:id/delete`です。public/main.jsが`window.confirm()`を表示します。キャンセルなら`event.preventDefault()`で送信しません。
2. サーバーはログイン・ID・投稿者本人を確認します。削除確認のJavaScriptは権限確認の代わりではありません。
3. `DELETE FROM questions WHERE id = $1 AND user_id = $2`で対象を削除します。
4. answers.question_idの`REFERENCES questions(id) ON DELETE CASCADE`により、その質問に属する回答がDBによって削除されます。別の質問の回答は残ります。
5. `res.redirect(303, '/')`で一覧へ戻ります。

ベストアンサーが付いている質問の削除も統合テストで確認します。質問自体を残して回答だけを削除する場合には、best_answer_idの外部キーにある`ON DELETE SET NULL (best_answer_id)`で選択だけが解除されます。

## 用語と実装の対応

| 用語 | 意味・実装例 |
|---|---|
| req.body | POSTフォームの入力。questions.jsのtitle/content/category |
| req.params | URLの可変部分。`/:id`の質問ID |
| req.query | `/?q=配列&category=授業`の検索条件。routes/index.js |
| req.session | サーバー側のログイン情報。auth.jsがuserを保存 |
| pool.query() | 接続プールを使ってSQLを実行。結果のrowsは行の配列 |
| SQLプレースホルダー | `$1`など。値をSQL構造と分離する |
| INSERT INTO | 新しい行を追加する |
| SELECT | 行を読み取る |
| UPDATE | 既存の行を変更する |
| DELETE | 行を削除する |
| WHERE | 対象となる行を条件で限定する |
| JOIN | questions.user_idとusers.idから投稿者名を取得する |
| LEFT JOIN | 回答0件でも質問を一覧に残す |
| COUNT(a.id) | 回答IDを数える。COUNT(*)では回答0件時の数え方が変わる |
| ORDER BY | 新着順または回答件数順に並べる |
| ON DELETE CASCADE | 親の質問を消すと子の回答も消す |
| res.render() | EJSに値を渡してHTMLを返す |
| res.redirect() | 別のURLへ移動するようブラウザに指示する |

## 発展機能

A：routes/auth.js、app.js、sessionテーブル。登録時にbcrypt.hash(password, 12)でハッシュ化し、ログイン時にbcrypt.compare()で照合します。平文パスワードは保存しません。Session IDは成功時にregenerate()で再生成し、PostgreSQLにSessionを保存します。ユーザー名の重複はUNIQUE制約で防ぎ、23505エラーを表示に変換します。

B：middleware.jsのrequireLogin、questions.jsのrequireOwner、answers.jsのuser_id比較。EJSのボタン表示も分けますが、認可の本体はサーバー側です。

C：questions.jsの`/:id/best-answer`。質問1行にbest_answer_idを1つだけ保存します。空文字ならNULLとして解除します。EXISTSで対象の回答が同じ質問に属することを確認します。schema.sqlの複合外部キーでも同じ関係を保証します。回答の削除は設定解除になります。is_resolvedには触れません。

E：routes/index.js。キーワードはタイトルと本文をILIKEで検索します。%と_はエスケープして通常の文字として扱います。カテゴリ・解決状態も同じWHEREで併用します。回答をLEFT JOINし、COUNT(a.id)で件数を取得します。並べ替えSQLは「newest」「answers」に対応する固定の文字列だけを使用します。

G：schema.sqlのboolean型is_resolved、questions.jsの`/:id/status`。true/false以外を拒否し、所有者だけが更新します。views/index.ejsとquestion.ejsで同じDB値を表示します。ベストアンサーの有無とは独立です。

## 安全対策の読み方

- EJSの`<%= ... %>`は入力値をエスケープします。`<%- ... %>`は固定のpartialをincludeする箇所だけに使います。
- middleware.jsのcsrfはSessionにランダムなトークンを保存し、すべてのPOSTでフォームの値と照合します。
- Session CookieはHttpOnly・SameSite=Lax、本番のみSecureです。HTTPSの本番で使用してください。
- app.jsのhelmetはHTTPヘッダーを設定します。インラインJavaScriptを使わないため削除確認は外部のmain.jsです。
- ログイン・登録POSTは15分30回に制限します。現構成は1インスタンス向けです。
- DB接続先・Session秘密鍵は.envに置き、Gitに登録しません。
- try/catchでDBエラーをnext(err)に渡し、内部情報を画面に出さず共通エラー画面にします。

## 5分動画の構成案

| 時間 | GitHubで開く場所 | 自分の言葉で説明するポイント |
|---|---|---|
| 0:00〜0:25 | README、ファイル一覧 | Express・EJS・pgの役割、質問と回答の関連 |
| 0:25〜1:55 | new.ejs、question-form.ejs、questions.jsのCreate | action/method、req.body、SessionのID、$1〜$4、INSERT、RETURNING、redirect |
| 1:55〜3:20 | edit.ejs、questions.jsのrequireOwnerとUpdate | req.params.id、所有者比較、SET、WHERE、変更後の表示 |
| 3:20〜4:40 | question.ejs、main.js、questions.jsのDelete、schema.sql | 確認ダイアログ、DELETEの対象、CASCADEで回答も削除 |
| 4:40〜5:00 | schema.sqlまたは一覧 | DBに残ることと実装機能を短く説明 |

録画前にGitHubへプッシュし、ブラウザ上の実コードを表示します。本人の声で録画し、Macで再生できるMP4等を共有してください。動画URLは共有権限を確認し、教員が開けることを確かめます。

## 理解確認の練習問題

1. フォームのnameをtitleからsubjectに変えただけだと、なぜ質問を投稿できなくなる？
2. $4と配列のどの値が対応する？ 更新処理で指し示せる？
3. user_idをフォームから受け取る方式にはどんな問題がある？
4. 編集フォームを開いた後、別ユーザーとしてPOSTしたらどこで拒否される？
5. ON DELETE CASCADEがなければ、質問に回答があるとき削除はどうなる？
6. INNER JOINとLEFT JOINでは回答0件の質問の表示にどんな差がある？
7. ベストアンサーを削除しても解決済みの状態が変わらないのはなぜ？
8. 並べ替え条件をそのままSQLへ埋め込まない理由は？
9. Cookieにパスワードは入る？ Sessionデータはどこに保存される？
10. CSRFトークンがないPOSTと、他人の投稿へのPOSTはそれぞれどこで拒否される？

確認の手がかり：1 req.body.title、2 UPDATEの配列、3 なりすまし、4 requireOwner、5 外部キーが削除を拒否、6 LEFT JOINだけ0件も残る、7 別カラム・別ルート、8 SQL構造の固定、9 IDだけがCookieで実データはsessionテーブル、10 csrfと所有者チェック。

## 動画で指すコード
1. [Create](../routes/questions.js#L19)で、タイトルがreq.bodyからINSERTの2番目の値に入り、投稿者IDがSessionから来ることを示します。
2. [Update](../routes/questions.js#L44)で、質問12ならURLの12がWHEREの$4、所有者IDが$5になることを説明します。
3. [Delete](../routes/questions.js#L58)で削除対象を示し、[外部キー](../schema.sql#L20)でその質問の回答だけが消える理由を説明します。
