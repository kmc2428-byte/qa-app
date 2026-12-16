# まなびQ — 授業質問・解決Q&A

Node.js / Express / PostgreSQL / pg / EJSで作成した学生向けQ&Aサイトです。基本機能と発展課題A・B・C・E・Gを実装しています。いいね・通知・画像投稿はありません。

**提出はまだ完了していません。** 公開アプリは [まなびQ](https://qa-app-tksb.onrender.com/) です。本人の声による解説動画の提出が必要です。機能が実装されていても得点を保証するものではありません。

## ローカルで起動する

Node.js 22以上（本プロジェクトは24.2.0で確認）、PostgreSQL 15以上が必要です。既存のNode.js・PostgreSQLがあれば利用できます。PostgreSQL 15以上が必要なのは複合外部キーの`ON DELETE SET NULL (best_answer_id)`を使うためです。

1. ソースコードを取得し、qa-appがある場所で`npm ci`を実行します。
2. 起動中のPostgreSQLに、授業用DBとは別の`class_qa`を作成します。
3. `.env.example`を`.env`へコピーし、DATABASE_URLを自分のDBに合わせます。
4. SESSION_SECRETを以下で生成した値に置き換えます。

```sh
node -e "console.log(require('node:crypto').randomBytes(48).toString('hex'))"
```

5. `npm run db:init`でテーブルを作成し、`npm start`で起動します。

`schema.sql`は既存データを削除せず再実行できます。ただし既存テーブルの列を自動変更する移行スクリプトではありません。必ずこの課題用に用意したDBに適用してください。

## 環境変数

| 変数 | 用途 | ローカル | 公開環境 |
|---|---|---|---|
| DATABASE_URL | PostgreSQL接続文字列 | .envの専用DB | サービスが発行した接続先 |
| SESSION_SECRET | Cookie署名用秘密鍵 | 32文字以上のランダム値 | 別のランダム値、再デプロイでも維持 |
| NODE_ENV | 本番設定 | development | production |
| PORT | HTTPポート | 3000 | ホスティングサービスの指定値 |
| TRUST_PROXY | 1段のHTTPSプロキシを信用 | 0 | Renderでは1 |
| DATABASE_SSL | 証明書検証付きTLS | false | DBの接続仕様に合わせる |
| TEST_DATABASE_URL | 統合テスト専用DB | class_qa_testへの接続先 | 本番では設定不要 |

秘密鍵・パスワード・本番DB接続URLをREADMEやGitHubへ貼らないでください。`.env`、`.local`、node_modulesは.gitignoreで除外しています。

## ディレクトリと主なURL

| ファイル | 役割 |
|---|---|
| app.js | Express設定、Session、CSRF、Router、エラー処理 |
| db.js | pg.Poolと環境変数 |
| schema.sql | users/questions/answers/sessionと制約 |
| routes/questions.js | 質問のCreate・Update・Delete、状態・ベストアンサー |
| routes/answers.js | 回答の登録・削除 |
| routes/index.js | 一覧、検索、並べ替え |
| routes/auth.js | 登録・ログイン・ログアウト |
| request-helpers.js | 入力検証、ログイン必須、CSRF |
| views/ | EJS画面。表示はエスケープする |
| public/ | CSSと削除確認用JavaScript |
| scripts/init-db.js | schema.sqlを実行 |
| tests/integration.test.js | 実DB・実HTTP・サーバー再起動の検証 |
| docs/explanation.md | 用語、CRUD解説、動画構成、練習問題 |
| docs/grading-checklist.md | 配点ごとの実装・検証・未確認事項 |

GET `/`は公開の質問一覧、GET `/questions/:id`は詳細です。変更操作はすべてPOSTで、SessionとCSRFトークンを確認します。パスワードはbcryptでハッシュ化し、SessionもPostgreSQLに保存します。

## テスト

アプリ用DBとは別に末尾が`_test`のDBを作成してください。テストは固有名のユーザーと投稿を作り、終了時にそのテスト投稿・ユーザーを削除します。

```sh
TEST_DATABASE_URL='postgresql://qa_local@127.0.0.1:55432/class_qa_test' npm test
```

通常のWebサーバーとは別の空きポートでテスト用サーバーを起動します。結果は`docs/test-results.txt`、採点項目との対応は`docs/grading-checklist.md`を確認してください。

## GitHubへ登録する

GitHubにログインし、新しいリポジトリ`qa-app`を作成します。README・.gitignore・Licenseの初期追加は選択しません。教員がコードを閲覧できる公開範囲を選んでください。既存の授業用リポジトリへ上書きしないでください。

以下はqa-app内で実行します。既にGit初期化・コミット済みなら、init/add/commitの再実行は不要です。

```sh
git init -b main
git add .
git status --short
```

一覧に`.env`や`.local/pgdata`がないことを確認してからコミットします。

```sh
git commit -m "Build student Q&A app"
git remote add origin https://github.com/kmc2428-byte/qa-app.git
git push -u origin main
```

認証を求められたらGitHubが案内する認証方法を使用してください。トークンをソースコードに書かないでください。プッシュ後、GitHubでroutes/questions.jsを開けることを確認します。提出URLは作成・プッシュの成功後に確定します。

## 無料構成で公開する

[Renderでデプロイを開始](https://render.com/deploy?repo=https://github.com/kmc2428-byte/qa-app)。ログイン後、Blueprintのプレビューで Web Service と Postgres が両方 Free であることを確認して適用します。支払い方法の追加や有料プランが求められたら中断してください。リポジトリの render.yaml がDB接続先を内部接続で渡し、Sessionの秘密鍵を生成します。サービスが Live になったら表示された HTTPS URL で下記の手順7〜9を実行します。

無料DBは作成後30日で期限を迎えます。採点日まで利用できる時期に作成してください。無料Webサービスは15分間アクセスがないと休止し、次の初回表示に約1分かかることがあります。[Render無料枠の仕様](https://render.com/docs/free)

## 手動で設定する場合

このアプリは静的サイトではありません。Node.jsのWeb ServiceとPostgreSQLの両方が必要です。以下は2026-12-08に公式資料を参照した手順です。プランの費用・DBの保存期限・スリープ条件は契約時に確認してください。

1. GitHubへのプッシュを完了します。
2. Renderにログインし、New → Postgresで専用DBを作成します（PostgreSQL 15以上）。Web Serviceと同じリージョンにします。
3. New → Web Serviceで上記リポジトリを接続します。qa-app自体をリポジトリにした場合、Root Directoryは空欄です。
4. LanguageはNode、Build Commandは`npm ci`、Start Commandは`npm run db:init && npm start`を設定します。初期化SQLはデータを消さず再実行できます。
5. 環境変数に`NODE_ENV=production`、`TRUST_PROXY=1`、ランダムな`SESSION_SECRET`、RenderのInternal Database URLを`DATABASE_URL`として登録します。PORTはサービス側の設定を使用します。
6. 内部DB接続と外部接続でTLSの条件が異なるため、DBの公式接続手順に合わせてDATABASE_SSLを設定します。外部接続でTLSが必要ならtrueにします。証明書エラーの回避として検証を無効にしないでください。
7. デプロイ後のHTTPS URLでユーザー登録・ログインし、質問の登録→一覧/詳細→編集→回答→削除を確認します。
8. 再デプロイ後も質問・ユーザーが残り、ログイン状態が保持されることを確認します。
9. docs/grading-checklist.mdの公開環境欄を実際の結果で更新します。教員の環境から閲覧できるURLを提出します。

本構成はWeb Service 1インスタンスを想定します。認証の回数制限はインスタンス内メモリを使い、SessionはPostgreSQLを使います。複数インスタンスに増やす場合は回数制限の共有ストアも必要です。

公式資料：[Expressの公開](https://render.com/docs/deploy-node-express-app)、[環境変数](https://render.com/docs/configure-environment-variables)、[PostgreSQL接続](https://render.com/docs/postgresql-creating-connecting)、[Session保存](https://www.npmjs.com/package/connect-pg-simple)。

## 提出と未完了事項

- GitHubリポジトリURL：[kmc2428-byte/qa-app](https://github.com/kmc2428-byte/qa-app)。
- 公開WebアプリURL：[まなびQ](https://qa-app-tksb.onrender.com/)。
- 解説動画URL：未収録。本人の声で、GitHub上の実コードを示して5分程度説明する。
- ローカル統合テストとブラウザ検証の結果はチェックリストを参照。

コードの対象は基本50点＋発展22点、動画は別に20点です。公開・動画を含めた92点分の提出完了とは区別してください。

## 復旧済みMacの起動とログ確認

このMacでは同期対象外の復旧用DBを使います。元のデータディレクトリは保存されています。新規クローンでは上の初期設定に従ってください。

```sh
QA_DATA="$HOME/Library/Application Support/manabi-qa/pgdata-recovered-20261214"
pg_ctl -D "$QA_DATA" status
# 停止中の場合のみ
pg_ctl -D "$QA_DATA" -l "$HOME/Library/Application Support/manabi-qa/postgres.log" -o '-h 127.0.0.1 -p 55432 -k /tmp' start
```

起動時に startup_database_failed が出たら、DB接続先、DBの起動、schema.sqlの適用を確認します。運転中の request_failed は時刻・エラーコードとPostgreSQLログを照合してください。
