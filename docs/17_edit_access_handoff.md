# NatuLaboの編集権限を第三者へ共有する

対象リポジトリ: https://github.com/sei0520tg-ship-it/natulabo-portal

## コードを編集してもらう場合：GitHubへ招待する

1. 相手にGitHubのユーザー名を教えてもらいます。アカウントがなければ相手が作成します。
2. リポジトリを開き、所有者のGitHubアカウントでログインします。
3. `Settings` → `Collaborators` → `Add people` と進みます。
4. 相手のGitHubユーザー名またはメールアドレスを入力して招待します。
5. 相手が届いた招待を承認すると、コードの編集・更新ができます。

個人所有リポジトリへの共同編集者の追加は、所有権の移譲ではありません。相手へアカウントのパスワードを渡す必要はありません。[1] [2]

## Manusで同じサイトを共同編集してもらう場合

このサイトを制作しているタスクの共有ボタンから、`Collaboration／共同編集` を選び、相手のメールアドレスを招待します。閲覧専用の`Share／共有リンク`とは異なります。相手は自分のManusアカウントで参加して修正を依頼できます。

共同編集者は過去の会話・出力も閲覧できます。クレジットはタスク所有者負担です。共有前に、会員の個人情報や機密情報が相手へ見える範囲を確認してください。共同編集で制作タスクの所有権が自動的に移るわけではありません。[3]

## 動画・イベントなどの内容だけ管理してもらう場合

相手がNatuLaboサイトへ会員登録した後、現在の管理者が会員管理画面でその人を管理者に変更します。「はい」の確認後に反映されます。

これはサイト内の管理権限です。GitHubのコード編集やManusの公開・制作環境の権限とは別です。管理者は会員情報や閲覧ログも見られるため、信頼できる担当者だけに付与してください。

## GitHubの更新と公開は別の操作

GitHubへpushしても、現在のWebDevの公開サイトが自動で更新されるとは限りません。制作環境へ変更を反映し、型チェック・テスト・ビルドを確認してからWebDevの「公開」を実行します。

今回の制作環境とGitHubには別のGit履歴があります。更新する際はGitHubのmainを起点に最新版のソースを反映して通常のコミット・pushを行い、`force-push`で履歴を上書きしないでください。

会員データ・動画の登録データ・ログ・ResendのAPIキー・DB接続文字列は、コードだけの引き継ぎには含まれません。実運用を相手の環境へ移す場合は、DBのバックアップと復旧、環境変数、画像ストレージ、DNS、YouTube設定、Resend送信ドメインを別途引き継ぐ必要があります。秘密情報をGitHubへコミットしないでください。

## 参考資料

[1]: https://docs.github.com/articles/inviting-collaborators-to-a-personal-repository "GitHub共同編集者への招待"
[2]: https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/repository-access-and-collaboration/permission-levels-for-a-personal-account-repository "個人所有リポジトリの権限"
[3]: https://manus.im/docs/features/collab "Manus共同編集"
