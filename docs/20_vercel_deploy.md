# Vercel での本番運用（2026-11-27 移行）

Manus のホスティングを離れ、GitHub（`natulabo/natulabo-portal`）→ Vercel の自動デプロイで運用する。
データベースは外部の MySQL（TiDB Cloud Serverless）、画像は Vercel Blob。

## 構成

| 役割 | 使うもの | 補足 |
| --- | --- | --- |
| ホスティング | Vercel（Build Output API） | `pnpm run build:vercel` が `.vercel/output` を生成する |
| API | 1 つの Serverless Function | `server/_core/vercel.ts` を esbuild で 1 ファイルに束ねる |
| 静的ファイル | Vercel CDN | `dist/public` をそのまま配信。`/api/*` 以外は `index.html` にフォールバック |
| DB | MySQL（TiDB Cloud Serverless） | `DATABASE_URL` に TLS 付きの接続文字列 |
| 画像 | Vercel Blob | `BLOB_READ_WRITE_TOKEN`。保存先 URL は絶対 URL になる |
| 定期処理 | Vercel Cron（1 日 1 回） | `CRON_SECRET` を Bearer で照合。管理画面の「今すぐ同期」も使える |

ローカル開発（`pnpm run dev`）と Docker（`pnpm run build` → `node dist/index.js`）は従来どおり動く。

## 環境変数（Vercel Project Settings → Environment Variables）

| 変数 | 必須 | 内容 |
| --- | --- | --- |
| `DATABASE_URL` | ○ | 例: `mysql://USER:PASS@HOST:4000/DB?ssl={"rejectUnauthorized":true}` |
| `JWT_SECRET` | ○ | 32 文字以上のランダム文字列。変えると全員ログアウトになる |
| `CRON_SECRET` | ○ | Vercel Cron の認証用。32 文字以上のランダム文字列 |
| `BLOB_READ_WRITE_TOKEN` | ○ | Vercel Blob ストアをプロジェクトに接続すると自動で入る |
| `PUBLIC_SITE_URL` | ○ | `https://natulabo.website`（パスワード再設定メールのリンク先） |
| `ENABLE_EXPERIMENTAL_COREPACK` | ○ | `1`。`package.json` の `packageManager`（pnpm 10.4.1）でビルドするため |
| `RESEND_API_KEY` / `RESET_EMAIL_FROM` | 任意 | パスワード再設定メールを送る場合 |
| `YOUTUBE_API_KEY` / `YOUTUBE_PLAYLIST_ID` / `EVENT_SHEET_CSVS` | 任意 | 外部連携 |

`OAUTH_SERVER_URL`・`BUILT_IN_FORGE_API_*`・`VITE_APP_ID` は Manus 専用だったため設定しない。

## Vercel の制約（Hobby プラン）

- リクエスト本文は 4.5MB まで。画像アップロードはこれより小さいファイルにする。
- 関数の実行時間は最長 60 秒（`maxDuration`）。
- Cron は 1 日 1 回まで。YouTube 同期は 03:00 JST、イベント表同期は 03:30 JST に実行する。

## 初回セットアップの手順

1. TiDB Cloud で Serverless クラスターを作り、接続文字列を控える。
2. 手元でテーブルを作る: `DATABASE_URL='...' pnpm run db:push`
3. 旧サイトから書き出したデータを投入する（`backups/` は Git 管理外）:
   `DATABASE_URL='...' pnpm exec tsx scripts/import-manus-export.ts backups/manus-export-2026-11-27/export.json`
4. Vercel にプロジェクトを作成し、GitHub の `natulabo/natulabo-portal` を接続。Blob ストアを作成して接続。
5. 上の環境変数を設定し、デプロイ。
6. ドメイン `natulabo.website` と `www.natulabo.website` をプロジェクトに追加し、DNS を Vercel に向ける。

## 旧 Manus サイトの画像について

`/manus-storage/...` で始まる画像 URL は Manus のストレージを指しており、移行後は表示できない（404 を返す）。
管理画面から画像を再アップロードすると Vercel Blob の URL に置き換わる。
