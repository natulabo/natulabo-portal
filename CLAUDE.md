# Claude Code — NatuLabo Portal

最初に [AGENTS.md](AGENTS.md) を読み、同じ開発・セキュリティ・権限ルールに従ってください。ローカル手順、環境変数の根拠、安全な DB 移行、GitHub ブランチ/PR 運用は [docs/19_claude_codex_development.md](docs/19_claude_codex_development.md) にあります。

特に次を守ってください。

- 本番 DB・実会員データ・秘密値を開発やプロンプトに取り込まない。開発専用 DB と合成データを使う。
- `OAUTH_SERVER_URL` を設定せず、自前メール/パスワード認証を維持する。
- 削除済み写真を復元・再取得・再追加しない。
- 管理者は限定コンテンツのパスコード/個別承認を免除、一般会員のパスコード式は 15 分のページ内証明を必要とする。サーバーの認可を弱めない。
- `pnpm db:push` は生成と適用を行うため勝手に実行しない。手動適用済み 0010〜0017 は DB 履歴を照合せず再適用しない。
- 他の編集者の変更を上書きしない。範囲を絞ったブランチと PR を使う。secret を commit しない。
- `pnpm check`、`pnpm test`、`pnpm build` の実行結果を報告する。Manus チェックポイント、GitHub 同期、公開は別々に確認する。

本書は Claude Code 用の入口です。共通ルールの変更は AGENTS.md と開発ガイドへ反映し、相互に矛盾する独立ルールを増やさないでください。
