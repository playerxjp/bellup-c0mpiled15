# bellup 90秒デモ｜B2B SaaSのパイロット導入

## ユーザーと伝えたいこと

デモの主人公は、自社B2B SaaSを持つIT企業の創業者。経営者仲間のA社とはFacebook Messengerで、別会社B社の情報システム責任者とはメールで、パイロット導入を調整している。そこに別件として、戸上さんからLinkedInでハッカソンの審査員依頼が届く。

bellupは独立した返信アシスタント。問い合わせを受けたアプリからテキストをbellupの同じ入力欄に貼り、社内Slackや契約書にある根拠を確認し、返信案を元の会話に貼り戻す。送信は担当者が行う。英語の締めは “Wherever the message comes in, I check the sources in Bellup and reply right where the conversation started.”

このシナリオは[元の引き継ぎ資料](https://github.com/playerxjp/bellup-c0mpiled15/blob/2dcef920e10f9868420675cfee48160e9b3a59d9/docs/hackathon/brief.md)のデモ題材を、採用ページ改修からパイロット導入に置き換えたもの。映像で示す実装範囲は撮影前の実機確認で決める。

## 撮影用の例

日付・社名・メッセージは撮影用の仮設定。画面に `Fictional demo data` を表示する。戸上さんからの招待も架空の演出。

| 入力 | 参照する根拠 | 返信案で伝えること |
| --- | --- | --- |
| **Messenger · A社の経営者**「来週、うちのチームで試せる？」 | A社のSlack。12月7日に社内準備、12月9日にA社へパイロットを開放予定。 | A社は12月9日から試用予定。 |
| **メール · B社の情シス責任者**「いつ使えますか？ 初回トレーニングは契約に含まれますか？」 | B社のSlack。12月10日に社内検証、12月14日にB社への提供開始予定。締結済み契約書に初回トレーニング1回を含む。 | B社への提供開始は12月14日予定。初回トレーニング1回が契約に含まれる。画面で日程と契約条項を示す。 |
| **LinkedIn · 戸上さん**「ハッカソンに審査員として参加してもらえますか？」 | 創業者が社内Slackで「ぜひ引き受けたいです。当日の定例は何時に終わりますか？」と確認を送る。会議の終了時刻は返信待ち。 | “I’d love to join. I’m checking when my last meeting ends and will confirm shortly.” |

## 絵コンテと英語ナレーション

| 時間 | 画面 | English voice-over |
| --- | --- | --- |
| 0:00–0:08 | `Founder, B2B SaaS company`。Messengerとメールの受信画面を短く映す。 | “I run a B2B software company. Two customers want to pilot our product, and they reach me in different places.” |
| 0:08–0:23 | MessengerのA社メッセージを同じbellupの入力欄へ貼る。Slackの日付を確認し、返信案をMessengerへ戻す。 | “A founder friend asks on Messenger if her team can try it next week. Bellup finds their pilot date in Slack. I check it and reply in Messenger.” |
| 0:23–0:44 | メールのB社メッセージをbellupへ貼る。B社の案件名・社外提供日・契約条項を映し、返信案をメールへ戻す。 | “The IT lead at another company emails me. Bellup finds their project, checks their rollout date in Slack, and shows the training clause in their signed agreement. I check both before I reply.” |
| 0:44–0:55 | LinkedInの招待が届く。社内Slackで参加したい旨と、定例の終了時刻の確認を送る。 | “Then Togami asks me on LinkedIn to judge a hackathon. I ask my team when my last meeting ends.” |
| 0:55–1:11 | 招待文をbellupに貼る。予定確認中として作った返信案をLinkedInの返信欄へ戻す。 | “While I wait, I can still reply. I’d love to join, and I’ll confirm when I know when my meeting ends.” |
| 1:11–1:23 | PR #2のClaude Code表記から、CIでのテスト失敗、修正後の成功に切り替える。 | “We used Claude Code to set up pull request checks. CI caught a test we broke on purpose. After we restored it, the checks passed.” |
| 1:23–1:30 | 同じbellupの入力欄に戻り、Messenger・メール・LinkedInから貼り付けて元の会話に返す流れを表示。 | “Wherever the message comes in, I check the sources in Bellup and reply right where the conversation started.” |

Software Factoryの素材は[PR #2](https://github.com/playerxjp/bellup-c0mpiled15/pull/2)、[失敗した実行](https://github.com/playerxjp/bellup-c0mpiled15/actions/runs/47475354877)、[修正後の成功](https://github.com/playerxjp/bellup-c0mpiled15/actions/runs/47475939578)。紹介するのは開発基盤のQA工程。

## 撮影前の確認と短縮案

- A社とB社の入力で、別々の案件と開始予定日が出ることを実機で確認する。B社では契約条項も表示し、両方の返信案を元のアプリへ手動で貼り戻せることを確認する。
- LinkedInシーンは、未登録の招待で実機が確認中の返信案を出せる場合にbellupの操作を撮る。社内の状況を表示する場合は、確認待ちのメッセージを撮影用の根拠として用意する。会議終了時刻と出席可否は確認待ちのままにする。
- 未登録の問い合わせに対応できなければ、LinkedInは創業者が直接返信する短い場面に変更し、締めの実機カットにはMessengerとメールを使う。時間が足りなければLinkedInの場面を省き、B社の根拠確認とSoftware Factoryの素材を残す。
