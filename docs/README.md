# NatuLabo Portal — ドキュメントインデックス

**プロジェクト:** dōTERRA愛用者向けの招待制・会員制ポータルサイト

**公開URL:** https://natudash-dztd4ccd.manus.space

**GitHub:** https://github.com/sei0520tg-ship-it/natulabo-portal

**最終更新:** 2026年11月16日

## 現在の構成

React・Vite・Tailwind v4・tRPC・Drizzle（MySQL）で構成されています。認証は招待コードと自前のメールアドレス・パスワード方式です。Manus OAuthは廃止済みのため、`OAUTH_SERVER_URL`を設定しないでください。

会員別のWA・WC種別と動画閲覧権限、チーム限定のイベント・キャンペーン、動画のお気に入り、今月・今週のTOP10、写真付き体験談・レシピの掲載申請と管理者承認に対応しています。ホームは当月イベントと準備の進捗を優先し、管理者が最大10枚の画像スライドを設定できます。

閲覧ログでは「メンバー別ログ詳細」の会員行・カードから、個人別の動画視聴進捗、ページ別閲覧回数、ページ閲覧履歴、動画再生履歴へ進めます。回数・履歴は選択した月の日本時間で集計し、動画進捗は全期間の最新値です。詳細履歴は最新200件まで、回数の集計は対象月の全記録を対象にします。古い重複進捗は会員・動画ごとに最新のものへまとめて表示します。

パスワード再設定は会員本人が申請するメール方式です。ResendのAPIキー、認証済み送信元、公開サイトURLのサーバー設定が必要です。管理者による手動リンク発行は廃止済みです。秘密情報の実値はGitHubへ入れないでください。

## 現在の運用・引き継ぎ資料

- [バックアップと復旧](12_backup_and_recovery.md)
- [Manus依存と移行時の注意](13_manus_migration.md)
- [ManusとClaude Codeの編集分担](14_manus_claude_workflow.md)
- [Resendによるメール再設定](15_password_reset_email.md)
- [WA・WC動画の閲覧権限](16_wa_wc_video_access.md)
- [第三者への編集権限共有・引き継ぎ](17_edit_access_handoff.md)

## 初期設計の参考資料

以下は旧設計を含みます。認証、フォント、画面構成、テーブル、APIが現在のコードと食い違う場合は、現在のコードと上記の運用資料を優先してください。

- [プロジェクト概要](01_project_overview.md)
- [DB設計](02_db_schema.md)
- [画面一覧](03_screen_list.md)
- [APIリファレンス](04_api_reference.md)
- [管理者ガイド](05_admin_guide.md)
- [デザインガイド](06_design_guide.md)
- [開発者ガイド](07_dev_guide.md)

GitHubの更新と公開サイトへの反映は別操作です。DB・登録コンテンツ・画像ストレージ・ログはコードだけでは引き継げません。詳しくは編集権限の引き継ぎ資料を確認してください。
