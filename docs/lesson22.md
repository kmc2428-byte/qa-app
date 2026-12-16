# 第22回　VercelとNeonでまなびQを動かす

GitHubの同じリポジトリで、Vercel用の変更を vercel ブランチにまとめました。公開先ごとに別のPostgreSQLを使うため、Renderで作ったアカウントや投稿はVercelでは表示されません。

| ファイル | 役割 |
|---|---|
| vercel.json | Expressを指定し、ビルド時に npm run db:init を実行します。scripts/init-db.js が schema.sql を読み、テーブルがなければ作成します。 |
| db.js | Vercel上では接続先のホスト名が .neon.tech で終わるか確認します。関数ごとのPoolを最大3接続に抑え、DBの休止からの復帰を15秒まで待ちます。 |
| .gitignore | Vercel CLIが作る .vercel ディレクトリを除外します。環境変数ファイルも既存の設定で除外します。 |
| docs/lesson22.md | 公開手順と、授業で説明するリクエストの流れをまとめています。 |

## 設定

1. NeonのFreeプランで新規プロジェクトを作り、PostgreSQL 15以上を選びます。Connectでプール接続のURLを取得します。
2. VercelのHobbyに専用プロジェクトを用意し、Production環境に DATABASE_URL（上のURL）、SESSION_SECRET（新規のランダム値32文字以上）、TRUST_PROXY（1）、NODE_ENV（production）を登録します。秘密の値は管理画面またはCLIの非表示入力で設定します。
3. GitHubの vercel ブランチをチェックアウトした状態で、専用プロジェクトに対して vercel --prod を実行します。Git連携を使う場合はProduction Branchを vercel に指定します。
4. 公開URLで登録、ログイン、投稿、検索、編集、回答、削除を確認します。

## 説明の練習

質問を投稿すると、Vercelが app.js の module.exports = app で公開したExpressにリクエストを渡します。routes/questions.js はセッションから投稿者IDを取り出し、pg の pool.query で Neon に INSERT します。次のGETでは同じDBから SELECT してEJSに渡します。関数が終了しても質問とセッションはPostgreSQLに残ります。

- ブランチを分けても同じDBに書き込めてしまうのはなぜでしょうか。実際の保存先を決める値は DATABASE_URL です。
- 接続先を変更してもSQLを使い続けられるのはなぜでしょうか。NeonもPostgreSQLを提供し、pgを通じて同じテーブル構成を利用できます。

## 公開結果

[第22回の公開サイト](https://qa-app-lesson22.vercel.app/) は Vercel Hobby と Neon Free を利用しています。GitHubの vercel ブランチからCLIで公開しました。更新時は対象プロジェクトを確認して再度 vercel --prod を実行します。

初回の500エラーは Vercel がルートの middleware.js をルーティング用の特殊なファイルとして認識したためです。共通処理を request-helpers.js に改名し、app.js と routes 内の auth.js、index.js、questions.js、answers.js の require 先を変更しました。各処理の内容は同じです。README と解説、チェックリスト内のファイル名も合わせました。

再公開後、公開URLで登録・重複拒否・ログイン・ログアウト、質問の作成・表示・編集・削除、回答、権限、検索・並べ替え、ベストアンサー、解決状態、再ログイン後の保持、関連回答削除を確認しました。テスト質問と回答は削除済みです。
