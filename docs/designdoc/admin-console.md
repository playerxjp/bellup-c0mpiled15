# 管理画面（デスクトップアプリのダウンロード、メンバー管理、利用状況）

- Issue: #71
- 状態: 決定
- 実装: #94（基盤）、#99（メンバーの規則）、#109（生成の失敗の記録）、#91（デスクトップアプリの CI と配布）、#107（ダウンロードのページ）、#111（招待を受ける画面）、#120（利用状況）、#117（招待の画面）、#122（メンバーとチームの画面）、#119（ナビゲーションとダッシュボード）

## 背景と目的

- デスクトップアプリ（`apps/desktop`）は開発者が手元でビルドするしかなく、メンバーが自分で手に入れる方法がない。
- チームのメンバーを招く・外す・役割を変える画面がない。Better Auth の organization の表（`member`・`invitation`）はあるが、操作はシードか API の直接呼び出しだけ。
- 返信案の成功指標（#24「手直ししてコピーした割合」、[reply-draft.md の成功指標](reply-draft.md#成功指標)）を見る手段がない。
- 返信・クライアント・管理の画面を行き来する入口がない（トップは開発用のチーム一覧だけ）。

中身（ダウンロード・メンバーとチームの管理・利用状況・共通のナビゲーション）、配布方法（まず署名なし）、権限（管理は owner と admin、ダウンロードは全メンバー）は依頼者が決めた。それ以外の細部は下の「決めたこと」で仮決めし、人のレビューで変わりうる。

画面は #66（shadcn/ui、PR #70 で作業中）の `apps/web/src/components/ui/` の部品と `SiteHeader` を使う。画面の実装タスクは #66 のマージ後に始める。

## 採用した方法と理由

### 配布: GitHub Releases に `desktop-v<版>` のタグで置く

- **置き場所は GitHub Releases。** リポジトリが公開なので、アセットのダウンロードに認証が要らない。保存とダウンロードの費用がかからず、版ごとの履歴が残る。CI の `GITHUB_TOKEN`（`contents: write`）だけで置けるので、新しいトークンや秘密を作らない。
- **タグは `desktop-v<apps/desktop/package.json の version>`**（例 `desktop-v0.1.0`）。Web のリリース（bootstrap 7 の Release Please、まだ無い）とは別の版にする。デスクトップアプリは返信画面を開くだけの薄いシェルで、画面の修正は Web のデプロイで届くため、Web と同じ頻度で版を上げる必要がない。
- **GitHub の「Latest」にはしない**（`--latest=false`）。後で Release Please が Web のリリースを作ったときに、どちらが Latest かで揉めないようにする。ダウンロードのページはタグの接頭辞で探す。
- **アセットは dmg 2 つと `SHA256SUMS.txt`。** ファイル名は `bellup-<版>-arm64.dmg`・`bellup-<版>-x64.dmg`（`electron-builder.yml` に `artifactName: "${productName}-${version}-${arch}.${ext}"` を足して固定する）。zip は自動更新用なので、自動更新を作るまで置かない。
- **署名はいまの ad-hoc 署名のまま。** Developer ID の署名・公証・自動更新・Windows 版は #71 の対象外。初回は Gatekeeper に止められるので、ダウンロードのページに開き方を書く。

選ばなかった案:

- **Vercel Blob**: 置ける容量と転送量に費用がかかり、CI に書き込み用のトークン（`BLOB_READ_WRITE_TOKEN`）と Terraform の設定が要る。公開の Blob は URL を知っていれば誰でも取れるので、GitHub Releases より守れるわけでもない。ログインした人だけに配るなら Route Handler で中継する必要があり、AGENTS.md の「Route Handler は外部からの入口だけ」から外れる。
- **`apps/web/public/` に dmg を置く**: 100MB 前後のバイナリをリポジトリと Vercel のビルドに含めることになる。
- **Release Please に相乗りする**: まだ導入されておらず、Web の版とデスクトップの版を結び付ける理由もない。

リポジトリを非公開にすると、Releases のアセットはログインしていない人が取れなくなる。非公開にする予定はなく、GitHub Releases のままにする（「決めたこと」の 18）。予定が変わったら配布場所を見直す。

### CI: `desktop-release.yml` を macOS ランナーで動かし、版が上がったときだけ公開する

`.github/workflows/desktop-release.yml` を新しく作る。

| きっかけ | 動き |
|---|---|
| PR で `apps/desktop/**` かこのワークフローが変わった | macOS ランナーで dmg を作るだけ（公開しない）。`BELLUP_URL` はダミーの `https://bellup.invalid`。成果物は 3 日だけ残す |
| `main` への push で同じパスが変わった | `apps/desktop/package.json` の版のタグ `desktop-v<版>` が無ければ、dmg を作って Release を作る。あれば何もしない（「公開済み」とログに出す） |
| `workflow_dispatch`（手動） | `main` への push と同じ。`BELLUP_URL` を設定し直したあとに、版を上げて再実行するときなどに使う |

- **dmg を作る操作は「`apps/desktop/package.json` の版を上げる PR をマージする」こと。** 版を上げなければ、`apps/desktop` を直しても公開されない。版を上げずに同じタグを作り直すことはしない（ダウンロード済みの人と中身が食い違うため）。
- **ランナーは `macos-latest`（Apple シリコン）。** electron-builder は 1 台で arm64 と x64 の両方を作れる。macOS ランナーの分数は Linux より多く消費するが、公開リポジトリでは無料の範囲に入る。PR では `apps/desktop/**` を変えたときだけ動く。
- **公開のジョブだけに `contents: write` を与える。** PR のジョブは `contents: read`。fork の PR では書き込み権限を持たない。アクションはほかのワークフローと同じくコミット SHA で固定する。
- **`BELLUP_URL` は GitHub の環境 `staging` の変数から読む**（`environment: { name: staging, deployment: false }`）。`infra/vercel.tf` の `local.staging_url` を `infra/github_environments.tf` が入れる。独自ドメイン（`staging_domain`）がなければ、Vercel が割り当てる本番の URL `https://<app_name>-verification.vercel.app` にする（「決めたこと」の 4）。空なら `scripts/build.mjs --release` が止まるので、公開のジョブは失敗する。本番の Vercel プロジェクトができたら、`production` の環境と本番のドメインに切り替える（その PR で設計メモを直す）。本番ができるまで staging を開くことは依頼者が決めた（「決めたこと」の 4）。
  - Preview の URL は Vercel Authentication で守られ、デプロイごとに変わるので使わない（reply-draft.md と同じ）。
  - staging の独自ドメインと `.vercel.app` の本番の URL は、いまの `standard_protection`（Vercel の Legacy Standard Protection）では守られない。メンバーがデスクトップアプリから開けるのは、これらの URL か、将来の本番のドメイン。URL を知っている人はログイン画面まで開ける（依頼者が了承）。
  - **staging の公開。** Release Please のリリースジョブ（bootstrap 7）はまだ無いので、それができるまでは `main` への push を Vercel の Git 連携がそのまま staging へデプロイする（`infra/vercel.tf` の `ignore_command` を外す）。staging のビルドだけ、ビルドの前に staging DB へ `prisma migrate deploy` を適用する（`build_command`。Production の `DATABASE_URL` は Neon の `staging` ブランチを指すことを依頼者が確かめた）。リリースジョブを作るときに、この運用をやめてジョブに移す。
- **Release の本文**に、開く URL（`BELLUP_URL`）、コミット SHA、初回の開き方へのリンク（ダウンロードのページ）を書く。

選ばなかった案:

- **`main` へのマージのたびに作る**: 版がコミットごとに増え、中身の変わらない dmg がたまる。`apps/desktop` を変えない PR では作らないとしても、README の修正だけで新しい版になってしまう。
- **タグの push をきっかけにする**: タグを手で打つ手順が増え、`package.json` の版とずれうる。
- **PR では Linux で TypeScript の型だけ確かめる**: いまの `ci.yml` の `pnpm verify` が型と `build` を見ているが、dmg を作る段階（electron-builder の設定や ad-hoc 署名）の誤りは macOS で作らないと分からない。

### ナビゲーション: 共通のヘッダーに「クライアント」「ダウンロード」「管理」、トップはダッシュボード

- `apps/web/src/components/app-header.tsx`（サーバーコンポーネント）を作り、#66 の `SiteHeader` に渡すナビゲーション・ログアウト・`Fictional demo data` をまとめる。セッションと「いまの組織の役割」を読み、**owner・admin にだけ「管理」を出す**。出し分けは表示だけで、権限は各ページと Server Action で確かめる。
- ナビゲーションの項目: 「bellup」（トップ）・「クライアント」（`/clients`、#50〜#52）・「ダウンロード」（`/download`）・「管理」（`/admin`、owner・admin のみ）。項目と出し分けは `src/features/navigation/items.ts` の関数にして Vitest で試す。
- 登録画面（`(registry)/layout.tsx`）は、自前のナビゲーション（「クライアント」だけ）を `AppHeader` に置き換える。#50〜#52 の画面は変えない。
- **`/reply` には共通のナビゲーションを置かない。** `/reply` はデスクトップアプリの小さなウィンドウ（常に前面）で開く画面で、そこで別のページに移ると、次に ⌘⇧B で開いたときに返信画面ではなくそのページが出てしまう。`/reply` のヘッダーは #66 のまま（アプリ名・メールアドレス・ログアウト）にする。`/login` と `/invite/<id>` も置かない。
- **トップ（`/`）は、ログインしていればダッシュボード**にする。カードを 3〜4 枚並べ、それぞれの入口にする: 「デスクトップアプリ」（「返信案はデスクトップアプリで作ります。⌘⇧B で開きます」と「デスクトップアプリをダウンロード」→ `/download`）、「クライアント」、「管理」（owner・admin のみ）。**ナビゲーションにもダッシュボードにも `/reply` へのリンクは置かない**（依頼者の判断。下の「返信はデスクトップアプリだけで使う」）。ログインしていなければ、いまのトップ（本番以外は開発用のチーム一覧）に「ログイン」のリンクを足す。
- 管理の中は `(console)/admin/layout.tsx` にタブ（「メンバー」`/admin/members`・「招待」`/admin/invitations`・「チーム」`/admin/settings`・「利用状況」`/admin/usage`）を置く。`/admin` は `/admin/members` に移る。
- 新しいページは `src/app/(console)/` のルートグループに置く（`/download`・`/admin/**`）。`/invite/<id>` はログイン前にも開くので、ルートグループに入れない。

選ばなかった案:

- **すべての画面を 1 つのルートグループに移す**: `(registry)` の画面（#50・#51 が作業中）を動かすことになり、衝突する。レイアウトごとに `AppHeader` を置けば足りる。
- **`/reply` にもナビゲーションを置く**: 上の理由。ブラウザーで `/reply` を開いた人はトップのリンクで戻れる。
- **ダッシュボードに利用状況の数字を出す**: member にも見せるかどうかを決める必要があり、#71 の範囲を超える。

### 返信はデスクトップアプリだけで使う（依頼者の判断）

返信案の生成はデスクトップアプリだけで使い、Web は登録・管理・ダウンロードのためのものにする。

- **`/reply` を普通のブラウザー（`window.bellup` がない）で開いたら、返信の入力欄を出さず**、「返信案はデスクトップアプリで作ります」という案内と「デスクトップアプリをダウンロード」（`/download`）・「トップへ」（`/`）のリンクを出す。
- 判定は画面（クライアント）で `window.bellup` があるかどうかで行う。サーバーでは分からないので、最初の描画では入力欄も案内も出さず（読み込み中の表示）、判定してからどちらかを出す。`useSyncExternalStore` のサーバー側の値を「不明」にして、hydration の食い違いを起こさない。
- **これは見た目の切り替えで、守りではない。** `window.bellup` は誰でも作れる。Server Action（`generateReplyDraft`・`recordReplyCopy` など）はいまのままログインと所属で守り、ブラウザーかどうかでは止めない（reply-draft.md の「決めたこと」の 3 の理由と同じ）。
- **E2E はいまどおり `page.addInitScript` で偽の `window.bellup` を入れて確かめる。** いまの `reply-draft.spec.ts` には偽の `window.bellup` を入れずに `/reply` を開くテストがあるので、偽物を入れる処理を共通の補助（`tests/e2e/support/bellup.ts`）にし、`/reply` の入力欄を使うすべての spec（`reply-draft.spec.ts`、#56 の `provisional-reply.spec.ts`、#61 の `reply-attachments.spec.ts`）で使う。偽物を入れないときに案内が出ることも E2E で確かめる。
- ログインしたあとの既定の移り先（`next` が無いとき `/reply`）は変えない。デスクトップアプリの「ログイン画面を開く」から来たときに返信画面に戻るため。ブラウザーでログインした人は案内から `/download` かトップに進める。
- reply-draft.md の「デスクトップアプリと画面の取り決め」「画面」の `/reply`、「決めたこと」の 3（「ブラウザーでも使える状態にし、案内はしない」）が変わるので、同じ実装タスク（分割表の 11）で直す。
- `/reply` は #56（仮の返信の画面）・#61（参考資料の画面）が作業中なので、このタスクはその 2 つのマージ後に始める。

選ばなかった案:

- **サーバーで User-Agent を見て出し分ける**: Electron の User-Agent は変えられ、守りにもならない。画面の判定と同じく見た目の切り替えにしかならず、サーバーとクライアントで判定が食い違うおそれが増える。
- **Server Action でブラウザーからの生成を拒む**: ブラウザーとデスクトップアプリを確実に区別する手段がない（`window.bellup` も User-Agent も偽れる）。区別するにはデスクトップ用の秘密やトークンが要り、reply-draft.md の「デスクトップ用のトークンを作らない」から外れる。

#50 の「トップからのリンク」（`page.tsx` のリンク 1 つ）は、ナビゲーションの「クライアント」が受け持つ。ナビゲーションのタスクと #50 は `apps/web/src/app/page.tsx` が重なるので同時に渡さず、後からマージする方が合わせる。

### 権限: いまの組織の役割を毎回 DB で確かめ、見せないページは 404

- `apps/web/src/server/auth/context.ts` に共通の関数を置く（基盤のタスク）。
  - `loadActiveMembership()`: ログインと、いまの組織（`resolveActiveOrganizationId`、reply-draft と同じ決め方）の `member.role` を読む。所属が無ければ `null`、未ログインなら `AuthorizationError("unauthenticated")`。
  - `requireActiveRole(allowed)`: Server Action 用。役割が `allowed` に無ければ `AuthorizationError("forbidden")`（`error.tsx` で扱う）。
  - `requireAdminPage(pathname)`: 管理のページ用。未ログインなら `/login?next=<pathname>` に移る。所属が無い・役割が owner・admin でなければ `notFound()`。
  - `requireMemberPage(pathname)`: ダウンロードのページ用。役割は問わない。所属が無ければ `null`（ページが「組織に所属していません」を出す）。
- **member が管理の URL を開いたら 404**（`not-found.tsx`）。403 の画面を出すと「管理画面がある」ことは分かるが、AGENTS.md の「見せないものは `notFound()`」にそろえる。
- 役割はセッションに持たせず毎回 DB で読む。役割を変えた・外した直後から効く。
- **メンバーの操作は Better Auth の organization の API（`auth.api.updateMemberRole`・`removeMember`・`createInvitation`・`cancelInvitation`・`updateOrganization`）を、`headers` と `organizationId` を渡して Server Action から呼ぶ。** Better Auth 1.7.29 は次をすでに拒む（`routes/crud-members.mjs`・`crud-invites.mjs` で確かめた）。Server Action はその前に `src/features/admin/members.ts` の同じ規則で確かめ、利用者に見せる理由を返す。`/api/auth/organization/*` を直接呼ばれても同じ規則が効く。
  - owner 以外は、owner の役割を変えられない・owner にできない・owner として招待できない
  - 最後の owner は外せない・owner 以外にできない
  - member は招待・役割の変更・削除・チーム名の変更ができない
- **自分自身は外せない**（画面と Server Action で拒む）。抜ける操作（退会）は #71 の対象外。自分の役割を下げることはできる（owner は最後の owner でなければ）。下げると管理画面が 404 になる旨を確認のダイアログに書く。

### 招待: メールは送らず、招待のリンクを管理者が渡す

- メールを送る仕組み（送信サービス、送信元ドメイン、秘密）がまだ無い。`sendInvitationEmail` は設定せず、招待を作ったら **招待のリンク（`<origin>/invite/<招待の id>`）を画面に出し、コピーして渡す**。招待の id は Better Auth が作るランダムな文字列。
- 招待できる役割は member・admin。owner の役割で招待できるのは owner だけ（Better Auth の規則と同じ）。有効期限は Better Auth の既定の 48 時間（`apps/web/src/server/auth/index.ts` のコメントと同じ）。
- 保留中の招待を一覧にし、リンクのコピーと取り消しができる。同じメールアドレスへの保留中の招待があるときは、新しく作らず「すでに招待しています」と出す（リンクは一覧からコピーする）。
- **招待を受けるページ `/invite/<id>`**:
  - ログインしていなければ、チーム名と招待されたメールアドレスを出し、「アカウントを作って参加」（名前・パスワード。メールアドレスは招待のもので固定）と「ログインして参加」（`/login?next=/invite/<id>`）を選ばせる。
  - アカウントを作るのは `/login` と同じく `better-auth/react` のクライアントから既存の Route Handler（`/api/auth/sign-up/email`）を呼ぶ。続けて `organization.acceptInvitation` を呼び、いまの組織をそのチームにしてトップに移る。
  - 招待のメールアドレスと違うアカウントでログインしていたら、ログアウトを促す。
  - 招待が無い・期限切れ・取り消し済み・使用済みなら「この招待は使えません。管理者にもう一度招待を頼んでください」。
- アカウント作成の試行は、ログインと同じく 1 分 5 回までにする（`rateLimit.customRules` に `/sign-up/email` を足す、基盤のタスク）。

### 招待のないアカウント作成を止める（依頼者の判断）

管理画面で招待した人だけがアカウントを作れるようにする。基盤のタスク（#76）で行う。

- **`/sign-up/email` に Better Auth の `hooks.before` を掛ける。** 本文のメールアドレス（前後の空白を除いて小文字）に、`status = 'pending'` で期限内（`expiresAt > now`）の `invitation` が 1 件もなければ、`APIError("FORBIDDEN", { code: "INVITATION_REQUIRED" })` で拒む。どの組織の招待でもよい（参加するのは `/invite/<id>` の受け入れで決まる）。判定は `apps/web/src/server/auth/sign-up-guard.ts` の `canSignUp(db, email, now)` にして Vitest で試す。
- **アカウントを作れる入口は事実上 `/invite/<id>` だけになる。** `/api/auth/sign-up/email` を直接呼んでも、招待のあるメールアドレスでなければ作れない。招待のあるメールアドレスで直接作った場合も、招待を受け入れるまでどの組織にも所属しない（いまと同じく何も見られない）。
- **フックはサーバーからの `auth.api.signUpEmail` にも効く**（Better Auth 1.7.29 の `api/dispatch.mjs` は `auth.api` の呼び出しでも `hooks.before` を通す）。そこで**シードはアカウント作成の API を使わず**、`(await auth.$context)` の `password.hash` と `internalAdapter.createUser`・`internalAdapter.linkAccount`（`providerId: "credential"`）で作る。Better Auth の `sign-up.mjs` と同じ作り方なので、ログインはこれまでどおり `/api/auth/sign-in/email` で通る。何度実行しても重複しない（メールアドレスで探してから作る）。既存の E2E（`auth.spec.ts`・`login.spec.ts`・`reply-draft.spec.ts` など）はシードのユーザーでログインするだけなので影響しない。
- **試行の制限との関係**: 制限（1 分 5 回、IP ごと）はフックより前に数えるので、招待のない試行も 1 回に数える。E2E でアカウントを作るのは #76（拒否の確認 1 回）・#78（招待してから API で作る）・#80（画面で作る）で、spec ごとに 1〜2 回に抑える。Preview の E2E で 429 が出たら、制限を緩めずに止まって聞く。
- `/invite/<id>` は `INVITATION_REQUIRED` を「この招待は使えません」と同じ文で出す（ページを開いたあとに取り消された場合）。

選ばなかった案:

- **`emailAndPassword.disableSignUp: true`**: 招待の受け入れでもアカウントを作れなくなる。招待のときに管理者がアカウントとパスワードを作る形になり、パスワードを人づてに渡すことになる。
- **`databaseHooks.user.create.before` で止める**: ユーザーの行を作る直前に止められるが、どの入口からの作成かを区別できず、将来ほかのログイン方法（SSO など）を足すと同じ規則がかかる。入口の `/sign-up/email` に掛ける方が範囲がはっきりする。
- **サーバーからの呼び出し（`request` が無い）だけ通す**: シードを変えずに済むが、Server Action から `auth.api.signUpEmail` を呼ぶと素通りになる。

選ばなかった案:

- **招待のメールを送る**（Resend など）: 送信サービスの契約・ドメインの設定・秘密の管理が要る。別の issue にする。
- **招待のときに管理者がパスワードを決めてアカウントを作る**: パスワードを人づてに渡すことになる。

### 利用状況: `$queryRaw` の SQL で集計し、直近 7・30・90 日を選ぶ

- 集計は `src/features/admin/usage.ts` で **Prisma の `$queryRaw`（タグ付きテンプレート）** に SQL を書く。「手直ししてコピーした」は `reply_draft_copy.text` と `reply_draft."generatedText"` という別の表の列を比べる必要があり、Prisma Client の `where` では書けない。値はすべてテンプレートのパラメーターで渡し、文字列を組み立てない。結果は zod で形を確かめ、`bigint` を `number` にする。
- **期間は直近 7 日・30 日・90 日**（`/admin/usage?days=30`、既定 30）。終わりはいま。表示は日本時間。週ごとの推移も同じ期間で出す（週は日本時間の月曜始まり）。
- **数え方**（reply-draft.md の成功指標と同じ定義）:
  - 作成数: 期間内に作られた `reply_draft` の件数（仮の案件 #29 を含む）
  - コピー数: そのうち「コピー」ボタンで 1 回以上コピーされた返信案の数（`reply_draft_copy.trigger = 'button'`）。生成直後の自動コピーはほぼ 100% になるので数えない
  - 手直ししてコピーした数と割合: ボタンでコピーした文が `generatedText` と違う返信案の数と、作成数に対する割合
  - 生成の失敗数: 期間内の `reply_draft_failure` の件数（下の「データ」）
  - コピーは、返信案が作られた期間で数える（コピーした日ではない）。割合の分母と分子を同じ返信案にそろえるため
- **メンバー別の内訳**: いまのメンバー全員（0 件の人も）と、期間内に記録があるがメンバーではなくなった人（「メンバーではありません」）。ユーザーを消した記録（`userId` が NULL）は「削除したユーザー」にまとめる。
- 合計はメンバー別の合計と一致させ、E2E で「1 件作ると作成数が 1 増える」ことを確かめる。

選ばなかった案:

- **Prisma Client だけで書く**: 返信案とコピーを全部読み込んでアプリで比べることになり、件数に比例して遅くなる。
- **TypedSQL（`prisma/sql/*.sql` と `$queryRawTyped`）**: 型は付くが、`prisma generate --sql` に DB の接続が要り、CI の `pnpm verify`（DB の準備より前に動く）と Vercel のビルドの手順を変える必要がある。
- **期間を日付で自由に選ぶ**: 最初は成功指標（週 1 回見る）に足りる固定の期間で始める。

## 画面

ログインしていない人は `/login?next=<いまのパス>` に移る（`/invite/<id>` を除く）。

`/`（トップ）

| 状態 | 表示 | 次に取れる操作 |
|---|---|---|
| 未ログイン | いまのトップ（本番以外は開発用のチーム一覧）と「ログイン」 | ログインする |
| ログイン済み・所属なし | 「組織に所属していません」、「ダウンロード」へのリンク | — |
| ログイン済み | ダッシュボード: 「デスクトップアプリ」（返信案はデスクトップアプリで作る旨と `/download` へのリンク）・「クライアント」のカード。owner・admin には「管理」のカードも。`/reply` へのリンクは無い | 各画面を開く |

共通のヘッダー（`/reply`・`/login`・`/invite/<id>` 以外のログイン後の画面）

| 役割 | ナビゲーション |
|---|---|
| owner・admin | bellup・クライアント・ダウンロード・管理、メールアドレス、ログアウト |
| member | bellup・クライアント・ダウンロード、メールアドレス、ログアウト |

`/reply`（返信画面。#24 の画面に、ブラウザーでの案内を足す）

| 状態 | 表示 | 次に取れる操作 |
|---|---|---|
| 判定前（最初の描画） | 読み込み中の表示（入力欄も案内も出さない） | — |
| `window.bellup` がある（デスクトップアプリ） | いまの返信画面（reply-draft.md・provisional-reply.md・reply-attachments.md の「画面」） | — |
| `window.bellup` が無い（普通のブラウザー） | 「返信案はデスクトップアプリで作ります」、「デスクトップアプリをダウンロード」（`/download`）、「トップへ」（`/`） | ダウンロードのページを開く |

`/download`（全メンバー）

| 状態 | 表示 | 次に取れる操作 |
|---|---|---|
| 所属なし | 「組織に所属していません」 | — |
| 配布あり | 最新の版と公開日、「Apple シリコン（M1 以降）用をダウンロード」「Intel 用をダウンロード」、自分の Mac の種類の確かめ方（アップルメニュー →「この Mac について」）、対応 OS（macOS 12 以降）、初回の開き方、使い方 | ダウンロードする |
| まだ配布していない | 「まだ配布していません」 | — |
| 取得できない（GitHub の API の失敗） | 「最新版を確かめられませんでした」と GitHub Releases の一覧へのリンク | 一覧から取得する |

初回の開き方と使い方（ページに書く文。「開発元を確認できない」を許可する手順を案内することは依頼者が決めた）:

1. dmg を開き、bellup を「アプリケーション」にドラッグする。
2. 初めて開くと「開発元を確認できない」などと出て開けない（署名していないため）。
   - macOS 15 以降: 一度開こうとしたあと、システム設定 →「プライバシーとセキュリティ」の下にある「このまま開く」を押し、もう一度開く。
   - macOS 14 以前: Finder で bellup を右クリック（control を押しながらクリック）→「開く」→「開く」。
3. bellup はメニューバーに常駐する（Dock には出ない）。メニューバーのアイコン →「ログイン画面を開く」でログインする。
4. 返信したいメッセージをコピーして ⌘⇧B を押すと、返信画面が前面に開く。⌘⇧B はブラウザーのブックマークバーの表示切り替えと同じキーで、bellup が動いている間はそちらが効かなくなる。

`/admin/members`（owner・admin）

| 状態 | 表示 | 次に取れる操作 |
|---|---|---|
| 表示 | メンバーの一覧（名前・メールアドレス・役割・参加日）。自分には「あなた」 | 役割を変える、外す |
| 役割を変える | 役割の選択（変えられる役割だけ）と「保存」。自分を下げるときは確認のダイアログ（「管理画面を開けなくなります」） | 保存、キャンセル |
| 外す | 確認のダイアログ（「◯◯さんをチームから外しますか」） | 外す、キャンセル |
| 拒否 | 「最後の owner は外せません」「最後の owner の役割は変えられません」「owner の役割は owner だけが変えられます」「自分自身は外せません」 | — |

操作できない行には、操作のボタンを出さない（理由をツールチップか小さな文で出す）。

`/admin/invitations`（owner・admin）

| 状態 | 表示 | 次に取れる操作 |
|---|---|---|
| 表示 | 招待の欄（メールアドレス・役割）と「招待のリンクを作る」。保留中の招待の一覧（メールアドレス・役割・期限・招待した人） | 招待する、リンクをコピー、取り消す |
| 作れた | 「招待のリンクを作りました。48 時間以内に本人に渡してください」とリンク、「コピー」 | コピーする |
| 入力が不正・拒否 | 欄の下に理由（「メールアドレスの形が正しくありません」「すでにメンバーです」「すでに招待しています」「owner として招待できるのは owner だけです」） | 直す |

`/admin/settings`（owner・admin）

| 状態 | 表示 | 次に取れる操作 |
|---|---|---|
| 表示 | チーム名（今の値）と「保存」 | 変える |
| 入力が不正 | 「チーム名を入力してください」「チーム名は 100 文字までです」 | 直す |
| 保存できた | 「保存しました」。ヘッダーとダッシュボードのチーム名も変わる | — |

`/admin/usage`（owner・admin）

| 状態 | 表示 | 次に取れる操作 |
|---|---|---|
| 表示 | 期間の切り替え（7 日・30 日・90 日）と対象の日付。合計（作成数・コピー数・手直ししてコピーした数と割合・生成の失敗数）、週ごとの推移の表、メンバー別の表 | 期間を変える |
| 記録が 0 件 | 数はすべて 0、割合は「—」 | — |

`/invite/<id>`（ログイン前でも開ける）

| 状態 | 表示 | 次に取れる操作 |
|---|---|---|
| 使えない招待 | 「この招待は使えません。管理者にもう一度招待を頼んでください」 | — |
| 未ログイン | 「◯◯（チーム名）に招待されています」、メールアドレス（固定）、名前、パスワード、「アカウントを作って参加」、「すでにアカウントがある場合はログイン」 | 作って参加する、ログインする |
| アカウントがすでにある（作成で拒否） | 「このメールアドレスはすでに登録されています。ログインしてください」 | ログインする |
| 招待と同じメールアドレスでログイン中 | 「◯◯に参加する」 | 参加する |
| 別のアカウントでログイン中 | 「招待されたメールアドレス（◯◯）でログインし直してください」と「ログアウト」 | ログアウトする |
| 参加できた | トップ（ダッシュボード）に移る | — |

## API

Server Action はすべて、最初に `requireActiveRole(["owner", "admin"])`（招待を受ける操作以外）を呼び、入力を `src/features/admin/schema.ts` の zod で確かめ、`src/features/admin/*.ts` の規則で確かめてから Better Auth の API を呼ぶ。Better Auth の拒否（`APIError` の `code`）は同じ理由に読み替え、想定外のものはそのまま投げる。

| Server Action | 入力 | 成功 | 利用者に見せる理由 |
|---|---|---|---|
| `changeMemberRole` | `memberId`, `role`（owner・admin・member） | 一覧を再表示 | `invalid`, `not_found`, `last_owner`, `owner_only` |
| `removeMember` | `memberId` | 一覧を再表示 | `not_found`, `last_owner`, `owner_only`, `self` |
| `createInvitation` | `email`, `role`（admin・member、owner は owner だけ） | `{ invitationId }`（画面がリンクを組み立てる） | `invalid`, `already_member`, `already_invited`, `owner_only` |
| `cancelInvitation` | `invitationId` | 一覧を再表示 | `not_found` |
| `renameOrganization` | `name`（前後の空白を除いて 1〜100 文字） | 「保存しました」 | `invalid` |

- 規則の関数（`src/features/admin/members.ts`）: `decideRoleChange({ actorRole, actorMemberId, target, newRole, ownerCount })`・`decideRemoval({ actorRole, actorMemberId, target, ownerCount })`・`allowedInviteRoles(actorRole)`。どれも `{ ok: true } | { ok: false; reason }` を返す純粋な関数で、画面のボタンの出し分けにも使う。
- 招待を受ける操作はクライアントから Better Auth の Route Handler（`/api/auth/sign-up/email`・`/api/auth/organization/accept-invitation`・`set-active`）を呼ぶ。ログイン画面と同じく、Route Handler に掛けた試行の制限を通すため。招待の表示に要る情報（チーム名・メールアドレス・状態）は、ページ（サーバーコンポーネント）が `src/features/invitation/accept.ts` の `loadInvitationForAcceptance(db, id, now)` で読む。返すのはチーム名・メールアドレス・状態（`valid`・`unusable`）だけ。
- 利用状況: `loadUsageReport(db, { organizationId, days, now })` → `{ range, totals, weekly, members }`。ページを開いたら `recordUsageReportView` で 1 行記録する（成功指標のため）。
- ダウンロード: `fetchLatestDesktopRelease(fetchFn)`（`src/features/desktop/release.ts`）→ `{ status: "available", version, publishedAt, arm64Url, x64Url, releaseUrl } | { status: "none" } | { status: "unavailable" }`。GitHub の REST API（`GET /repos/playerxjp/bellup-c0mpiled15/releases?per_page=30`）を認証なしで呼び、`draft`・`prerelease` を除いて `desktop-v` で始まるタグのうち最も新しく公開されたものを選ぶ。Next.js の `fetch` の `next: { revalidate: 600 }` で 10 分キャッシュする（認証なしの API は 1 時間 60 回まで）。リポジトリ名は定数にする。

## データ

マイグレーションが要る（基盤のタスクで 1 つ作る）。どちらも追加だけで、既存の列は変えない。

```prisma
enum ReplyDraftFailureReason {
  generation_failed // AI の失敗・30 秒超え・出力の検証で拒否（service.ts の generation_failed）
}

/// 返信案を作れなかった記録。利用状況の「生成の失敗数」に使う。返信対象や指示の文は残さない
model ReplyDraftFailure {
  id             String                  @id @default(cuid())
  organizationId String
  organization   Organization            @relation(fields: [organizationId], references: [id], onDelete: Cascade)
  userId         String?
  user           User?                   @relation(fields: [userId], references: [id], onDelete: SetNull)
  reason         ReplyDraftFailureReason
  createdAt      DateTime                @default(now())

  @@index([organizationId, createdAt])
  @@map("reply_draft_failure")
}

/// 利用状況のページを開いた記録（成功指標「週 1 回以上見る」のため）
model UsageReportView {
  id             String       @id @default(cuid())
  organizationId String
  organization   Organization @relation(fields: [organizationId], references: [id], onDelete: Cascade)
  userId         String?
  user           User?        @relation(fields: [userId], references: [id], onDelete: SetNull)
  days           Int          // 見た期間（7・30・90）
  createdAt      DateTime     @default(now())

  @@index([organizationId, createdAt])
  @@map("usage_report_view")
}
```

- 失敗として記録するのは `generation_failed` だけ。`no_match`（相手・案件が見つからない）・`sources_too_large`・入力の不正は、利用者の入力や登録の状態によるもので、生成の失敗ではないので数えない。
- 記録するのは `service.ts` の `generation_failed` を返す箇所（`src/features/reply-draft/failure.ts` の `recordReplyDraftFailure` を 1 行呼ぶ）。記録に失敗しても返信の画面には影響させない（`console.warn` だけ）。
- 過去の失敗は記録されていないので、このマイグレーションより前の期間の失敗数は 0 になる。利用状況のページに「生成の失敗数は ◯月◯日から記録」とは書かない（記録の開始は短い期間で過ぎるため）。
- Better Auth の表（`member`・`invitation`・`organization`）は変えない。Better Auth を更新したら `pnpm auth:generate` で差分を確かめる（AGENTS.md）。

### シード

- 役割の確認のため、`member@example.com`（名前「サンプル メンバー」、パスワードは `SEED_USER_PASSWORD`、サンプルチームの member）を足す。何度実行しても重複しない。
- シードのユーザー（owner と member）は、アカウント作成の API ではなく Better Auth の `internalAdapter` で作る（上の「招待のないアカウント作成を止める」）。すでにあるユーザーは作り直さない。
- `tests/e2e/smoke.spec.ts` の「サンプルチーム（メンバー 1 人）」は 2 人になるので、基盤のタスクで直す。
- E2E のメンバー操作は、テストの中で招待から新しいユーザーを作って行い、シードの 2 人の役割は変えない。

## 検証と公開

| 受け入れ条件（#71） | PR で確認する証拠 |
|---|---|
| ログイン後の画面に共通のナビゲーションがあり、owner/admin にだけ「管理」が出る | Vitest: `features/navigation/items.test.ts`（役割ごとの項目）。E2E: `tests/e2e/navigation.spec.ts`（owner と member でログインして比べる） |
| member が管理画面の URL を直接開いても、見られない（サーバーで確かめる） | Vitest: `server/auth/context.test.ts`（`requireAdminPage` が member で `notFound`、`requireActiveRole` が `forbidden`）。E2E: 各管理ページの spec で member が 404 |
| ダウンロードのページから最新の dmg を取得でき、初回の開き方が書いてある | Vitest: `features/desktop/release.test.ts`（タグの選び方・アセットの対応・失敗時）。E2E: `tests/e2e/download.spec.ts`（見出し・開き方の文・ナビゲーションから開ける）。実際の dmg の取得と Gatekeeper の確認は人が行う（下） |
| main へのマージ（またはリリースの操作）で dmg が CI で作られ、配布場所に置かれる | `desktop-release.yml` の PR での実行（dmg が成果物にできる）。マージ後の初回の Release `desktop-v0.1.0` を人が確かめる |
| owner/admin がメンバーを招待・役割変更・削除でき、最後の owner は外せない | Vitest: `features/admin/members.test.ts`（境界: owner が 1 人・2 人、admin が owner を操作、自分を外す）。E2E: `tests/e2e/admin-members.spec.ts`・`admin-invitations.spec.ts`・`invite.spec.ts` |
| （依頼者の判断）招待した人だけがアカウントを作れる | Vitest: `server/auth/sign-up-guard.test.ts`（招待なし・期限切れ・取り消し済み・大文字のメールアドレス・期限内）。E2E: `tests/e2e/sign-up.spec.ts`（招待のないメールアドレスで `/api/auth/sign-up/email` が 403）、`invite.spec.ts`（招待からは作れる） |
| 利用状況に、期間の作成数・コピー数・編集してからコピーした割合が出て、記録（reply_draft）の件数と合う | Vitest: `features/admin/usage.test.ts`（行の整形・割合・0 件）。E2E: `tests/e2e/admin-usage.spec.ts`（返信案を 1 件作って手直ししてコピーすると、作成数・コピー数・手直しの数が 1 ずつ増える） |
| （依頼者の判断）返信はデスクトップアプリだけで使う | E2E: `tests/e2e/reply-browser.spec.ts`（偽の `window.bellup` が無いと案内と `/download` へのリンクが出て、入力欄が無い）、`navigation.spec.ts`（ナビゲーションとダッシュボードに `/reply` へのリンクが無い）、既存の返信の E2E が偽の `window.bellup` を入れて通る |
| 画面は #66（shadcn/ui）の部品を使う | 各画面の PR のスクリーンショット（Preview、シードの架空データだけ）。インラインの `style` を使わない |

- 機能フラグは使わない。管理画面は owner・admin だけに見え、既存の画面の動きは変えない（`/reply` は変えない、登録画面はヘッダーだけ）。
- 切り戻し: Web は Vercel の前のデプロイに戻す。追加した 2 つの表は残っていても旧版の動きに影響しない。dmg は GitHub の Release を削除すればダウンロードのページから消える（10 分のキャッシュの後）。

### 人が行うこと

- **staging を出し、`BELLUP_URL` を設定する。** 本番ができるまで staging を開く（依頼者の判断）。`infra/` の変更をマージして HCP Terraform で apply する（GitHub の環境 `staging` に `BELLUP_URL`、Vercel の Production に `BETTER_AUTH_URL` が入り、`main` の自動デプロイが動くようになる）。apply の後に Vercel で `main` を Redeploy し（apply 前のマージのデプロイは省略されている）、Domains に出る `.vercel.app` の URL が `BELLUP_URL` と同じことを確かめる。
- **配布用のトークンは要らない**（`GITHUB_TOKEN` で足りる）。ただし、リポジトリの Settings → Actions → General の「Workflow permissions」で、ジョブが `permissions: contents: write` を宣言して使えることを確かめる。
- **初回の Release（`desktop-v0.1.0`）を確かめる。** CI のタスクの PR をマージしたあと、Actions の `desktop-release` が成功し、Release に dmg 2 つと `SHA256SUMS.txt` があること。失敗したら `BELLUP_URL` を確かめて `workflow_dispatch` で再実行する。
- **Gatekeeper での確認（実機の Mac）。** Apple シリコンの Mac（できれば macOS 15 以降と 14 以前の両方）と Intel の Mac で、ダウンロードのページから dmg を取り、ページの手順どおりに初回に開けること、⌘⇧B で返信画面が開くこと、ログインできること。ページの手順と違ったら、ダウンロードのページの文を直す issue を作る。
- **ダウンロードのページの文を読む。** 許可の手順（macOS 15 以降と 14 以前）が、実機の表示と合っているか確かめる。
- **macOS ランナーの利用時間を確かめる。** リポジトリを非公開にすると macOS ランナーは有料（Linux の 10 倍の分数）になる。

## 実装の分割

| 順 | Issue | 内容 | 触ってよい範囲 | 依存 |
|---|---|---|---|---|
| 1 | #76 | 基盤: 2 つの表のマイグレーション、シードの member とシードのユーザーの作り方の変更、zod スキーマと境界の Vitest、`server/auth/context.ts`（権限の共通関数）と Vitest、招待のないアカウント作成を止めるフックと試行の制限、スモークテストの人数 | `apps/web/prisma/schema.prisma`, `apps/web/prisma/migrations/**`（新しいディレクトリ 1 つ）, `apps/web/prisma/seed.ts`, `apps/web/src/features/admin/{schema,types}.ts` と `schema.test.ts`, `apps/web/src/server/auth/{context,sign-up-guard}.ts` と各 `*.test.ts`, `apps/web/src/server/auth/index.ts`（`rateLimit.customRules` と `hooks.before` だけ）, `tests/e2e/smoke.spec.ts`（人数だけ）, `tests/e2e/sign-up.spec.ts`（新規） | なし |
| 2 | #77 | メンバーの規則: `decideRoleChange`・`decideRemoval`・`allowedInviteRoles`、メンバー一覧の読み込み、Better Auth の拒否の読み替え | `apps/web/src/features/admin/members.ts` と `members.test.ts` | 1 |
| 3 | #78 | メンバーとチームの画面と Server Action と E2E（`/admin/members`・`/admin/settings`） | `apps/web/src/app/(console)/admin/{members,settings}/**`, `tests/e2e/admin-members.spec.ts` | 1・2・#66 |
| 4 | #79 | 招待の画面と Server Action と E2E（`/admin/invitations`） | `apps/web/src/app/(console)/admin/invitations/**`, `apps/web/src/features/admin/invitations.ts` と `invitations.test.ts`, `tests/e2e/admin-invitations.spec.ts` | 1・2・#66 |
| 5 | #80 | 招待を受ける画面と E2E（`/invite/<id>`） | `apps/web/src/app/invite/**`, `apps/web/src/features/invitation/**`, `tests/e2e/invite.spec.ts` | 1・#66 |
| 6 | #81 | 利用状況の集計と画面と E2E（`/admin/usage`） | `apps/web/src/features/admin/usage.ts` と `usage.test.ts`, `apps/web/src/app/(console)/admin/usage/**`, `tests/e2e/admin-usage.spec.ts` | 1・#66 |
| 7 | #82 | 生成の失敗の記録 | `apps/web/src/features/reply-draft/failure.ts` と `failure.test.ts`, `apps/web/src/features/reply-draft/service.ts`（`generation_failed` の箇所に呼び出しを 1 つ足すだけ）と `service.test.ts`（その確認だけ） | 1 |
| 8 | #83 | デスクトップアプリの CI と配布 | `.github/workflows/desktop-release.yml`（新規）, `apps/desktop/electron-builder.yml`（`artifactName` だけ）, `apps/desktop/package.json`（`version` を 0.1.0 にするだけ）, `apps/desktop/README.md`, `infra/github_environments.tf`（`staging` の `BELLUP_URL` だけ） | なし |
| 9 | #84 | ダウンロードのページと E2E（`/download`） | `apps/web/src/features/desktop/**`, `apps/web/src/app/(console)/download/**`, `tests/e2e/download.spec.ts` | 1・#66 |
| 10 | #85 | 共通のナビゲーションとダッシュボード（`/reply` へのリンクは置かない） | `apps/web/src/components/app-header.tsx`（新規）, `apps/web/src/features/navigation/**`, `apps/web/src/app/(console)/layout.tsx`, `apps/web/src/app/(console)/admin/{layout,page}.tsx`, `apps/web/src/app/(registry)/layout.tsx`, `apps/web/src/app/page.tsx`, `tests/e2e/navigation.spec.ts` | 1・#66 |
| 11 | #87 | `/reply` をブラウザーで開いたときの案内、E2E の偽の `window.bellup` の共通化、reply-draft.md の更新 | `apps/web/src/app/reply/reply-screen.tsx` と `apps/web/src/app/reply/` の新しい部品のファイル（`actions.ts`・`page.tsx` の認可は変えない）, `tests/e2e/support/bellup.ts`（新規）, `tests/e2e/{reply-draft,provisional-reply,reply-attachments}.spec.ts`（偽の `window.bellup` を入れる処理を共通の補助に替えるだけ）, `tests/e2e/reply-browser.spec.ts`（新規）, `docs/designdoc/reply-draft.md`（「デスクトップアプリと画面の取り決め」「画面」の `/reply`・「決めたこと」の 3） | #56・#61・#76 |

- 1 と 8 はすぐ渡せる。2・5・6・7・9・10 は 1 のマージ後に並列に渡す（5・6・9・10 は #66 のマージも待つ）。3・4 は 2 のマージ後（3 と 4 は並列）。
- 1 だけが Prisma を触る。#28 の基盤（#57）もマイグレーションを作るので、後からマージする方がマイグレーションを作り直す。
- 7 は `service.ts` を触るので、同じファイルを触る #56（仮の返信の画面）・#60（参考資料の生成）と同時に渡さない。先に渡した方のマージを待つ。
- 10 は `apps/web/src/app/page.tsx` を触るので、#50（トップからのリンク）と同時に渡さない。
- 11 は `apps/web/src/app/reply/**` と返信の E2E を触るので、作業中の #56・#61 のマージ後に始める（#28・#29 の残りのタスクとも同時に渡さない）。
- 1 のマージ後は、招待の無いメールアドレスではアカウントを作れない。E2E でアカウントを作る 3・5 は、先に API で招待を作る。アカウント作成は試行の制限（1 分 5 回、IP ごと）に数えるので、spec ごとに 1〜2 回に抑える。
- 3・4・6・9 のページは `(console)/layout.tsx`（10）が無くても表示できる。10 が先にマージされていれば、共通のヘッダーが付く。
- 3〜6・9・10 の E2E は、シードの owner（`SEED_USER_EMAIL`）と member（`member@example.com`）のセッションを使う。spec ごとにはログインせず、Playwright の `setup` プロジェクト（`tests/e2e/auth.setup.ts`）が 1 回ずつ保存した `SEED_SESSION_FILE`（owner）と `SEED_MEMBER_SESSION_FILE`（member）を `storageState` に渡す（#118。ログインの試行は IP ごとに 1 分 5 回まで）。member が各管理ページで 404 になることを、それぞれの spec で確かめる。
- どの実装タスクも依存（`package.json`・`pnpm-lock.yaml`）を足さない。#66 の部品に無いもの（例: タブ、表）が要るときは、`src/components/ui/` に shadcn の公式のソースと同じ形で足してよいが、依存の追加が要るなら止まって聞く。
- 8 は Web の画面に触らない。9 は 8 で決めたタグとファイル名（この設計メモ）を前提にし、8 のマージを待たない（配布が無い間は「まだ配布していません」になる）。

## 成功指標

#71 の成功指標を、DB に残る記録で見る。

```sql
-- 1. owner/admin が週に 1 回以上、利用状況を見ているか（チームごと、日本時間の週）
SELECT v."organizationId",
       date_trunc('week', (v."createdAt" AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Tokyo') AS week,
       count(*)                       AS views,
       count(DISTINCT v."userId")     AS viewers
FROM usage_report_view v
GROUP BY 1, 2
ORDER BY 1, 2;

-- 2. 招待で入ったメンバーが、参加から 7 日以内に返信案を 1 件以上作ったか
--    （返信画面はデスクトップアプリから開く前提。ブラウザーからの利用とは区別できない）
SELECT i."organizationId",
       count(*)                                              AS joined,
       avg((EXISTS (
             SELECT 1 FROM reply_draft d
             WHERE d."organizationId" = m."organizationId"
               AND d."userId" = m."userId"
               AND d."createdAt" < m."createdAt" + interval '7 days'
           ))::int)                                          AS drafted_within_7_days_rate
FROM invitation i
JOIN "user" u   ON lower(u.email) = lower(i.email)
JOIN member m   ON m."organizationId" = i."organizationId" AND m."userId" = u.id
WHERE i.status = 'accepted'
GROUP BY 1;
```

利用状況のページに出す数（作成数・コピー数・手直ししてコピーした割合）は、reply-draft.md の成功指標の SQL と同じ定義にする。

## 決めたこと

依頼者が決めたのは中身・配布方法（まず署名なし）・権限（管理は owner と admin、ダウンロードは全メンバー）。次の細部は 2026-12-05 に推奨で仮決めした（4・15・16・17・18 は依頼者が決めた）。人のレビューで変わったら、この節と該当する実装タスクを直す。

1. **配布場所は GitHub Releases**（タグ `desktop-v<版>`、Latest にしない、dmg 2 つと `SHA256SUMS.txt`）。理由: 公開リポジトリなので認証も費用も要らず、`GITHUB_TOKEN` だけで置ける。選ばなかった案: Vercel Blob（費用・トークン・公開 URL は守れない）、`public/` に置く（大きなバイナリをリポジトリとビルドに含める）。
2. **dmg を作る操作は「`apps/desktop/package.json` の版を上げて main にマージ」**（`workflow_dispatch` でも同じ処理）。版のタグがすでにあれば何もしない。理由: 中身の変わらない版を増やさず、ダウンロード済みのものと同じ版で中身が食い違わないようにする。選ばなかった案: マージのたびに作る、タグの push で作る、Release Please に相乗りする。
3. **CI は `desktop-release.yml` を新しく作り、`macos-latest` で arm64 と x64 を作る。** PR では作るだけ、main では公開まで。公開のジョブだけ `contents: write`。理由: dmg の段階の誤りは macOS で作らないと分からない。`ci.yml` の必須チェックには入れない（`apps/desktop` を変えない PR で待たせない）。
4. **`BELLUP_URL` は GitHub の環境 `staging` の変数**（Terraform で入れる。独自ドメインが無ければ Vercel の `.vercel.app` の URL。2026-12-05 に依頼者が決めた）。本番ができるまで staging を開くことは、2026-12-05 に依頼者が決めた（メンバーは本番ができるまで staging のデータで使う）。本番ができたら `production` に切り替える。理由: Preview は保護されていて URL も変わる。staging の独自ドメインはメンバーが開ける。選ばなかった案: リポジトリ全体の変数（環境ごとに分ける bootstrap 3.4 の方針から外れる）。
5. **ナビゲーションは `AppHeader` を各レイアウトに置き、`/reply`・`/login`・`/invite/<id>` には置かない。** 項目は「クライアント」（#50〜#52 の画面の呼び名に合わせ、issue の「取引先」と同じもの）・「ダウンロード」・「管理」（owner・admin のみ）。理由: `/reply` はデスクトップアプリの小さなウィンドウで、別のページに移ると次のショートカットで返信画面が出なくなる。選ばなかった案: すべてを 1 つのルートグループに移す（#50・#51 と衝突）。
6. **トップはログインしていればダッシュボード**（入口のカード）。ログインしていなければいまのトップに「ログイン」を足す。理由: 既存のスモークテストと開発用のチーム一覧を残す。選ばなかった案: 未ログインは `/login` に移す（開発用の一覧が見られなくなる）。
7. **管理の中は `/admin/members`・`/admin/invitations`・`/admin/settings`・`/admin/usage` のタブ。** 理由: 実装タスクごとにディレクトリを分けて並列に渡せる。選ばなかった案: メンバーと招待を 1 ページにする（同じファイルを 2 つのタスクが触る）。
8. **権限は `server/auth/context.ts` の共通関数で毎回 DB の役割を確かめ、管理のページは member に 404。** メンバーの操作は Better Auth の organization の API を通し、同じ規則を `features/admin/members.ts` でも確かめて理由を返す。理由: Better Auth 1.7.29 が owner の保護と最後の owner の保護をすでに持っているので、API を直接呼ばれても規則が効く。選ばなかった案: Prisma で `member` を直接書き換える（Better Auth の規則とフックを通らない）、403 の画面（AGENTS.md の `notFound()` の約束と違う）。
9. **自分自身は外せない。自分の役割は下げられる**（最後の owner でなければ、確認のダイアログ付き）。理由: 退会は対象外で、外すと戻せない。
10. **招待はメールを送らず、リンクを画面に出して管理者が渡す。** 招待できる役割は admin・member（owner は owner だけ）。期限は 48 時間。理由: メールの送信の仕組みが無い。選ばなかった案: 送信サービスを入れる（別の issue）、管理者がパスワードを決める。
11. **招待を受けるページでアカウントを作れる**（メールアドレスは招待のもので固定）。アカウント作成の試行は 1 分 5 回まで。理由: 新しいメンバーが開発者の手を借りずに使い始められる（#71 の成功指標）。
15. **招待のないアカウント作成を止める**（2026-12-05 に依頼者が決めた）。`/sign-up/email` の `hooks.before` で、保留中で期限内の招待があるメールアドレスだけを通す。シードは `internalAdapter` でユーザーを作る。理由と選ばなかった案は「招待のないアカウント作成を止める」の節。
16. **「開発元を確認できない」の警告は、ダウンロードのページに許可の手順を書いて案内する**（2026-12-05 に依頼者が決めた）。macOS 15 以降はシステム設定の「プライバシーとセキュリティ」→「このまま開く」、macOS 14 以前は右クリック →「開く」。版ごとの違いもページに書く。署名・公証は引き続き #71 の対象外。
17. **返信案の生成はデスクトップアプリだけで使う**（2026-12-05 に依頼者が決めた）。Web は登録・管理・ダウンロードのためのもの。ナビゲーションとダッシュボードに `/reply` へのリンクを置かず、`/reply` を普通のブラウザーで開いたら案内を出す。見た目の切り替えで、守りは Server Action のログインと所属のまま。理由と選ばなかった案は「返信はデスクトップアプリだけで使う」の節。
12. **利用状況は `$queryRaw` の SQL で集計し、期間は直近 7・30・90 日（既定 30）、日本時間。** 「コピー数」はボタンでコピーした返信案の数、「手直し」はコピーした文が生成した文と違うもの。コピーは返信案が作られた期間で数える。理由: reply-draft.md の成功指標と同じ定義にし、分母と分子をそろえる。選ばなかった案: Prisma Client だけ（全件を読む）、TypedSQL（生成に DB が要る）、自由な日付（最初は不要）。
13. **マイグレーションが要る**: `reply_draft_failure`（生成の失敗）と `usage_report_view`（利用状況を見た記録）を足す。理由: 失敗はいま記録されておらず、成功指標「週 1 回見る」も記録が無いと測れない。失敗として数えるのは `generation_failed` だけ。選ばなかった案: ログ（Vercel の保存は 1 日で、集計できない）、`reply_draft` に失敗の行を入れる（必須の列が多く、既存の集計が変わる）。
14. **ダウンロードのページは GitHub の API を認証なしで呼び、10 分キャッシュする。** Mac の種類は自動で判定せず、2 つのボタンと確かめ方を出す。理由: ブラウザーから Apple シリコンと Intel を確実には区別できない。
18. **リポジトリは公開のままにし、配布は GitHub Releases（署名なし）のままにする**（2026-12-05 に依頼者が決めた。非公開にする予定はない）。理由: 公開リポジトリなら Releases のアセットを認証なしで取れ、macOS ランナーも無料の範囲に入る。非公開にする予定ができたら、配布場所（1）とダウンロードのページ（14）を見直す。

### 人が判断すべき点

なし。
