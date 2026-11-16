# Claude Code / Codex 開発ガイド

NatuLabo Portal の既存コードを GitHub 経由で編集するための手順です。最初に [AGENTS.md](../AGENTS.md) を確認してください。Claude Code の入口は [CLAUDE.md](../CLAUDE.md) です。本書は秘密値・認証情報・実会員データを含みません。

既存の開発/移行資料には旧 OAuth や過去の DB 初期化手順が残っています。現行コード、最新の明示仕様、本書の安全上の注意を優先してください。GitHub 同期自体や公開を実施済みであることを、本書は保証しません。

## 1. 作業環境とブランチ

リポジトリの URL と権限は管理者から共有されたものを使います。GitHub への認証情報をコードや文書に書かないでください。既存の clone であればまず作業ツリーを確認し、変更があれば担当者と調整します。

```sh
git status --short
git fetch origin
git switch main
git pull --ff-only origin main
git switch -c feat/short-description
```

この例は未保存の変更がなく、`main` が承認済みの基準である場合に限ります。分岐や競合を強制 reset/push で解消しないでください。Manus とローカルで同じファイルを同時に編集しないよう、担当範囲と基準 commit を共有します。

## 2. ローカル実行

### 前提

- Node.js は Vite 7 の対応範囲 (`^20.19.0 || >=22.12.0`) を満たすものを使用します。新規環境では Node.js 22.12 以上の対応 LTS を推奨します。
- pnpm は `package.json` の `packageManager` を基準とします。本書作成時の指定は **10.4.1**。依存欄の pnpm バージョンではなくこちらを優先します。
- `pnpm-lock.yaml` と `patches/` を保持します。依頼なしに別パッケージマネージャーへ切り替えたり lockfile を更新したりしません。
- DB 操作をする前に、後述の開発専用 DB と環境設定を用意します。

Corepack を利用できる環境では `corepack enable` 後、プロジェクト内で `pnpm --version` を確認します。Corepack がなければ承認された方法で指定版を導入してください。

```sh
pnpm install --frozen-lockfile
pnpm check
pnpm test
pnpm build
pnpm dev
```

| コマンド | 現行 `package.json` の実体 / 注意 |
| --- | --- |
| `pnpm check` | `tsc --noEmit`。型検証 |
| `pnpm test` | `vitest run`。`vitest.config.ts` の `server/**/*.test.ts` と `server/**/*.spec.ts` |
| `pnpm build` | `vite build` とサーバーの esbuild。出力は `dist/` |
| `pnpm dev` | `NODE_ENV=development tsx watch server/_core/index.ts`。Express と Vite を同時起動 |
| `pnpm start` | ビルド済み `dist/index.js` を production モードで起動。公開操作ではない |
| `pnpm db:push` | **`drizzle-kit generate && drizzle-kit migrate`**。生成のみではなく DB 適用を伴う |
| `pnpm db:backup` | DB データを出力する。専用 DB でも出力を Git に含めない。本番で無断実行しない |

開発サーバーは既定で `http://localhost:3000/` です。3000 番が使用中なら後続の空きポートを選ぶため、実際の URL は起動ログを確認します。ポート変更には任意の `PORT` を使えます。`pnpm format` はリポジトリ全体を変更するので、限定した変更では対象ファイルだけ整形してください。

標準テストは外部設定検証を有効にしないで実行します。`RUN_PURCHASE_EMAIL_CONFIG_TEST`、`RUN_PURCHASE_RECIPIENTS_CONFIG_TEST`、`VALIDATE_RESET_EMAIL_CONFIG` は通常未設定にします。一部は実サービスへのリクエストを伴うため、専用設定と明示的な許可がない限り `1` にしません。シェルや Manus 側に注入された本番設定をそのまま引き継いでテストしないでください。

## 3. 環境変数 — 実コードに基づく最小構成

秘密値を調査・表示せず、ソース上のキーと用途だけを根拠にします。サーバーの起動入口は `dotenv/config` によりプロジェクトルートの `.env` を読みます。サーバーが `.env.local` を同じように読むと決めつけないでください。シェル/IDE/秘密管理機能が設定済みの環境変数を優先する場合もあるので、設定元を確認します。

### 通常のローカル認証・DB に必要なキー

| キー | 用途 / 根拠 |
| --- | --- |
| `DATABASE_URL` | 開発専用 MySQL 互換 DB の接続 URL。`server/db.ts`、`drizzle.config.ts` |
| `JWT_SECRET` | ローカル専用の強いランダム署名鍵。セッションと限定コンテンツ証明。`server/_core/env.ts`、`server/_core/sdk.ts`、`server/exclusiveTokens.ts` |
| `VITE_APP_ID` | ローカル用の非秘密アプリ識別子。セッション生成/検証で空でない値が必要。`server/_core/env.ts`、`server/_core/sdk.ts` |

空値だけの [環境設定見本](env.example) を `cp docs/env.example .env` でコピーし、専用の値を設定できます。`.env` はGit管理外です。`VITE_APP_ID` はローカル専用の識別子、`JWT_SECRET` はローカル専用に生成した強い乱数を使います。APIキーやDB接続先の実値をGitHubへ追加しないでください。

次は**値がすべて空の記述例**です。実際の値は Git 管理外の専用環境に安全に設定します。空のままで認証・DB 機能が動くという意味ではありません。

```dotenv
DATABASE_URL=
JWT_SECRET=
VITE_APP_ID=
```

### 対象機能を開発するときだけ設定するキー

| キー | 対象機能 / 根拠 |
| --- | --- |
| `PORT` | ローカル待受ポート。`server/_core/index.ts`。未指定時は 3000 |
| `BUILT_IN_FORGE_API_URL`、`BUILT_IN_FORGE_API_KEY` | 画像アップロード/ストレージ proxy 等。`server/storage.ts`、`server/_core/storageProxy.ts`。利用できる開発専用サービスがある場合のみ |
| `RESEND_API_KEY`、`RESET_EMAIL_FROM`、`PUBLIC_SITE_URL` | 再設定メール。`server/resetEmail.ts`。専用 Resend 設定と HTTPS のルート origin が必要 |
| `PURCHASE_INQUIRY_RECIPIENTS` | 購入相談の専用テスト宛先。`server/purchaseInquiries.ts`。上記 Resend/送信元設定と組み合わせる。本番宛先を使わない |
| `YOUTUBE_API_KEY`、`YOUTUBE_PLAYLIST_ID` | 開発用プレイリストの同期。`server/youtube.ts` |
| `YOUTUBE_DEFAULT_CATEGORY`、`YOUTUBE_LATEST_COUNT` | 同期時の任意設定。`server/youtube.ts`。未指定時はコードの既定値 |
| `EVENT_SHEET_CSVS` | 開発用イベント CSV の同期元。`server/eventSheetSync.ts`。1 行ごとに `ラベル|CSVのURL` 形式 |

旧テンプレートに存在するすべてのキーを必須化しません。`OWNER_OPEN_ID` は既存の管理者判定コードに参照がありますが、通常開発の必須キーや管理者免除の設定手段として追加しません。開発用管理者は、承認された方法で専用 DB 内だけに用意します。

`VITE_ANALYTICS_ENDPOINT` / `VITE_ANALYTICS_WEBSITE_ID` の HTML 参照や、未使用のテンプレート地図コンポーネント内のキーは、通常の認証・DB の最小設定に含めません。分析/地図を開発する場合だけ実際の使用箇所を再確認し、許可された開発用設定を利用します。

**`OAUTH_SERVER_URL` は廃止対象です。設定しないでください。** 一部の `_core` コードには OAuth 型・参照・初期化警告が残っていますが、現行の自前メール/パスワード認証の設定手順ではありません。警告対策として OAuth を再導入したり、本番 URL をコピーしたりしません。残存コードの整理は別の実装変更としてレビューします。

すべての `VITE_*` はブラウザへ公開される前提で扱います。サーバー専用秘密を入れないでください。秘密・cookie・パスコード・個人情報はチャット、AI プロンプト、スクリーンショット、ログ、PR 本文にも貼り付けません。

## 4. 開発専用 DB と安全なマイグレーション

### 専用環境の条件

本番とは別の DB と接続ユーザーを使用し、開発用ユーザーには専用 DB に必要な権限だけを与えます。テスト/ステージングも本番接続を流用しません。合成の管理者/会員/コンテンツを必要最小限用意し、本番 dump、会員一覧、招待コード、password hash、利用ログを取り込まないでください。

アプリ起動でも DB の更新が起こり得ます。`pnpm dev` や `pnpm test` の前に設定経路から接続先が専用 DB であることを確認し、URL やパスワードをターミナルへ表示して確認しないでください。

### 手動適用済み 0010〜0017 の注意

運用環境では **0010〜0017 が手動適用済み**という引き継ぎがあります。本書作成のために本番 DB を読み取ったものではありません。手動適用は Drizzle の DB 内適用履歴と一致しない場合があり、`drizzle/meta/_journal.json` にエントリーがあることだけで対象 DB に適用済みとは判定できません。

| ファイル | 主な変更（DDL に基づく要約） |
| --- | --- |
| `0010_puzzling_blob.sql` | 会員の誕生日列 (`users.birthday`) |
| `0011_glorious_firedrake.sql` | チーム、動画ソース、限定コンテンツ/アクセス、初期設定、イベント/会員への列追加 |
| `0012_lovely_lake.sql` | 動画のお気に入り |
| `0013_thick_dagger.sql` | WA/WC などの会員・動画閲覧権限 |
| `0014_quiet_ego.sql` | 投稿、利用表示設定、動画カテゴリ |
| `0015_sparkling_bloodstorm.sql` | 動画再生イベントとインデックス |
| `0016_needy_pandemic.sql` | 購入相談 (`purchase_inquiries`) |
| `0017_clumsy_fixer.sql` | 初期設定ステップのキー/アクション/アクセスコード/表示形式・一意制約 |

既存環境で盲目的に `pnpm db:push` / `drizzle-kit migrate` を実行すると、既存テーブル・列・インデックスの重複作成などで失敗する可能性があります。途中適用をロールバックできると決めつけないでください。

### 変更時の安全な順序

1. 接続先が専用 DB であることを確認する。既存環境では権限を持つ担当者が、実スキーマと DB 内のマイグレーション履歴、手動適用記録を照合する。会員データは読まない。
2. 現行の採番・SQL・snapshot/journal を保持して生成計画を作る。既存 SQL の番号を入れ替えたり、適用済みファイルやメタデータを削除して再生成したりしない。新規番号はブランチ間の衝突を確認する。
3. 必要なスキーマ変更を別の承認された実装タスクで行い、**生成だけ**を分離する。`drizzle.config.ts` は `DATABASE_URL` を要求するため、CLI にも安全な方法で専用 DB 設定を渡す。アプリの dotenv 読み込みと同じとは限らない。
4. 生成 SQL とメタデータの差分をレビューする。DROP/TRUNCATE、列の削除/型変更、制約追加、既存データの更新、部分適用時の復旧方法を確認する。
5. 専用 DB に限り、合意した適用順序で検証する。既存 DB の履歴整合は実スキーマを根拠に担当者が判断し、架空の適用記録を書き込んで済ませない。
6. 型・テスト・ビルドと合成データでの権限確認を行う。本番のバックアップ/復旧計画・適用計画は運用担当者が用意し、**本番適用は別の明示承認後**に実施する。

新しい空の専用 DB と既存の適用済み DB は扱いが異なります。空 DB でも古い SQL と現行スキーマの整合を点検し、レビュー済み初期化計画で構築します。「0010〜0017 をすべて skip」「履歴の全 SQL を無確認で再実行」「失敗したから現在のスキーマを強制 push」のいずれも既定手順にしません。

## 5. 最新の限定コンテンツ仕様

- ログイン中のサイト管理者 (`role === "admin"`) は、限定コンテンツをパスコード入力・個別承認なしで閲覧できます。免除判定はサーバー側で行い、一般会員から送られたロール値を信用しません。
- 一般会員の **パスコード式** はパスコード確認が必要です。署名付き証明の有効期限は **900 秒（15 分）** で、そのページのメモリー内だけに保持します。再読み込み・再入場・ログイン変更時には再入力します。承認式では管理者による個別承認を要します。
- 証明はユーザー・コンテンツ・認証セッション・パスコードハッシュに結び付きます。DB の永続解除、localStorage/sessionStorage への証明保存、別の会員への使い回しを実装しません。
- 管理者免除は匿名閲覧や非公開コンテンツの公開ではありません。取得 API でも認証・公開状態・認可を守り、未解除の一般会員には動画 URL を返しません。
- 実装根拠は `server/exclusiveTokens.ts`、`server/db.ts`、`server/routers.ts`、`client/src/pages/ExclusiveContents.tsx` と関連テストです。仕様と古い説明が食い違う場合に恒久解除へ戻さないでください。

テストは管理者、一般会員の未解除/正解/不正解/期限切れ、再入場、別ユーザー/別コンテンツ、パスコード変更、非公開を区別します。YouTube 限定公開 URL 自体の再共有をアプリから完全に防ぐものではありません。

## 6. デザインと写真

写真を再追加しないでください。削除された商品・人物写真や旧画像を Git 履歴から復元したり、外部サイトから取り直したりしません。写真なしで成立している現行 UI、クリーム/パステル系の面・アイコンを維持します。既存の運用コンテンツ画像の扱いと、新しい写真の導入は別の承認事項です。

## 7. PR・Manus・公開の切り分け

変更前に対象ファイルを調整し、チェックを実行します。ステージ対象はファイル名を明示して限定し、差分に秘密・会員データ・生成物が混ざっていないか確認します。`git add .` を習慣にしません。secret が漏れた場合は単に次の commit で消すだけでなく、運用者に連絡し失効/再発行などの対応を行います。

PR には目的、変更範囲、検証結果、DB/環境設定への影響、手動確認事項、公開の有無を記載します。チェック未実行や失敗があれば明記します。main へ直接 push せず、レビュー後の PR merge を基本とし、強制 push で他者の作業を上書きしません。

| 操作 | 意味 / 確認するもの |
| --- | --- |
| Manus チェックポイント | Manus 内の保存点。GitHub 同期や本番公開とは別 |
| Git commit / push | ローカル/リモートブランチへのコード保存。push 先と commit を確認 |
| PR merge | レビュー済み変更の main 反映。DB 適用や公開の証明ではない |
| 本番公開 | 承認された公開経路で別途実施。公開状態・対象 commit を確認 |

GitHub の push/merge が自動デプロイを起動する構成なら、事前にその連携を確認してください。「別操作」という区別は、自動連携が存在しないという意味ではありません。PR レビューと公開承認の境界を明確にします。

Manus へ戻す際は承認済みの GitHub commit を取り込み、他者の未保存変更を尊重して検証し、チェックポイントを保存します。必要な GitHub 同期と本番公開は、それぞれ実施・確認した場合だけ報告します。

### 完了報告のチェックリスト

- 変更ファイルと目的、共同編集の競合有無
- `pnpm check` / `pnpm test` / `pnpm build` の結果（未実行も記載）
- DB 変更と適用の有無、接続先が専用環境であること
- secret/実会員データを含めていないこと
- ブランチ・PR・GitHub 同期状態、Manus チェックポイント、本番公開の状態を別々に報告
