# NatuLabo Portal

dōTERRA愛用者向けの招待制会員ポータル。React 19 / Vite / Tailwind CSS v4 / tRPC / Drizzle ORM / MySQLで構築しています。

## 開発者向け入口

- **Claude Code・Codexで編集する手順:** [docs/19_claude_codex_development.md](docs/19_claude_codex_development.md)
- **AI編集者共通ルール:** [AGENTS.md](AGENTS.md)
- **Claude Codeの補足:** [CLAUDE.md](CLAUDE.md)
- **引き継ぎ・編集権限:** [docs/17_edit_access_handoff.md](docs/17_edit_access_handoff.md)
- **その他の運用資料:** [docs/README.md](docs/README.md)

## ローカル開発

Node.js 22系推奨。`package.json`に指定されたpnpmのバージョンを使用します。

```bash
git clone https://github.com/sei0520tg-ship-it/natulabo-portal.git
cd natulabo-portal
corepack enable
pnpm install --frozen-lockfile
cp docs/env.example .env
# .envに専用の開発用DB接続先とJWT_SECRETなどを設定
pnpm run dev
```

会員データ・投稿・閲覧ログ・アップロード済み画像の実体はGitHubには含まれません。DBスキーマだけでなく、開発用の招待・コンテンツ等の設定が必要です。既存本番DBを開発や試験に使わないでください。

**既存DBへ `pnpm run db:push` を無条件で実行しないこと。** 本番ではSQLを手動適用した履歴があり、DrizzleのjournalとDB側の適用履歴が一致するとは限りません。新規開発DBの準備と既存DBの更新は、開発手順のマイグレーション注意事項を先に確認してください。

## 検証

```bash
pnpm run check
pnpm test
pnpm run build
```

メール実配信設定のテストは明示的に有効化していない場合はスキップします。通常テストでは実会員へのメール送信や本番DB変更をしないでください。

## 主要機能

- 招待コードによる登録、自前メール＋パスワード認証（scrypt）、会員プロフィールと誕生日
- WA・WC種別、チーム、動画ソース別の閲覧権限（管理者のみ変更）
- 動画カテゴリ、お気に入り、今月・今週TOP10、視聴進捗
- 限定コンテンツのパスコード式／管理者承認式、サムネイル画像アップロード
- **限定コンテンツの管理者はパスコード・個別承認を免除。一般会員はパスコード確認または管理者承認が必要**
- はじめての方への6ステップ、完了チェック、会員別進捗
- 月間イベント、チーム別イベント・キャンペーン
- 体験談・クラフトレシピの掲載申請と管理者承認
- 月間滞在時間・閲覧回数、自由な色区分、メンバー別ログ詳細
- ログイン前の製品購入・相談フォーム、Resendによるメール通知（設定が必要）
- Resendによる本人宛パスワード再設定メール（設定が必要）

## 重要な運用ルール

1. 作業開始前にGitHub最新mainを取得し、他の編集者と同じファイルを同時編集しない。
2. 作業用ブランチ→テスト→Pull Request→mainへマージの順で進める。
3. `server/auth/`等の既存認証は依頼なく変更しない。`OAUTH_SERVER_URL`は廃止済みで設定しない。
4. Drizzleの既存SQL・番号・journalを再採番／改変しない。
5. `.env`、APIキー、会員データ、ログ、DBバックアップをコミットしない。
6. dōTERRAの商品写真は意図的に撤去済み。依頼なく再追加しない。
7. GitHubへのpush・Manusチェックポイント保存・公開サイトへの反映は別操作。GitHubへの更新だけでサイトが自動更新されるとは限らない。

画像ストレージやWebDev固有のランタイム機能を別環境で利用する場合は、[Manus依存の棚卸し](docs/13_manus_migration.md)と実装を確認してください。秘密設定はリポジトリに含めず、必要な環境へ別途安全に登録します。
