# チームのお知らせ

- Issue: #16
- 状態: 検討中

## 背景と目的

チームへの連絡がアプリの外で行われており、メンバーがアプリを開いても最新の連絡が分からない。オーナーがチームのページに短いお知らせを投稿し、メンバー全員が読めるようにする。

この機能は、ソフトウェアファクトリーの流れ（マイグレーション → Server Action → 画面 → 単体テスト・E2E → Preview の PR 専用 DB）を一通り確かめる最初の 1 件も兼ねる。

## 採用した方法と理由

- **新しいテーブル `announcement` を作る。** Better Auth の `organization.metadata` に入れる案は、件数が増えると扱いにくく、集計 SQL も書きにくいため採らない。
- **投稿は Server Action、権限はサーバーで確かめる。** `requireMembership(organizationId, ["owner"])` を DB に触れる前に呼ぶ。画面で投稿欄を隠すのは見た目のためで、権限の代わりにしない。
- **チームのページを `/teams/[slug]` に作る。** 所属していないチーム、未ログインの場合は 404 を返す（チームの存在を知らせない）。
- **ログイン画面は作らない。** E2E は Better Auth の API でログインし、同じブラウザーのコンテキストで画面を開く。

## 画面

`/teams/[slug]`

| 状態 | 表示 | 次に取れる操作 |
|---|---|---|
| オーナー | チーム名、投稿欄（140 文字まで、残り文字数）、お知らせ一覧 | 投稿する |
| メンバー（オーナー以外） | チーム名、お知らせ一覧（投稿欄なし） | 読むだけ |
| お知らせが 0 件 | 「お知らせはまだありません」 | オーナーは投稿する |
| 入力が不正 | 投稿欄の下に理由（「1〜140 文字で入力してください」） | 直して投稿する |
| 未ログイン、所属していないチーム、存在しないチーム | 404 | — |

トップページのチーム一覧から、各チームのページへリンクする。

## API

Server Action `postAnnouncement(formData)`（`src/app/teams/[slug]/actions.ts`）

- 入力: `organizationId`、`body`
- 検証: `src/features/announcement/schema.ts` の zod スキーマ。`body` は前後の空白を除いて 1〜140 文字（文字数は書記素ではなく JavaScript の文字列長で数える）
- 認可: `requireMembership(organizationId, ["owner"])`
- 成功: `{ ok: true }` を返し、ページを再検証する
- 利用者に見せる理由: `{ ok: false, reason: "invalid" }`（入力が不正）
- 権限がない場合は `AuthorizationError` を投げる（画面からは起きない操作のため、理由として返さない）

## データ

```prisma
model Announcement {
  id             String       @id @default(cuid())
  organizationId String
  organization   Organization @relation(fields: [organizationId], references: [id], onDelete: Cascade)
  authorId       String
  author         User         @relation(fields: [authorId], references: [id], onDelete: Cascade)
  body           String
  createdAt      DateTime     @default(now())

  @@index([organizationId, createdAt(sort: Desc)])
  @@map("announcement")
}
```

- 追加だけで、既存のテーブルと列は変えない。旧版のアプリはこのテーブルを使わないので、マイグレーションを先に当てても問題ない。
- `Organization` と `User` にはリレーションの逆側だけを足す（Better Auth のスキーマ生成と食い違わないか、`pnpm auth:generate` で確かめる）。
- 一覧は `organizationId` で絞り、`createdAt` の降順で 20 件。

## 検証と公開

seed に「メンバー」ロールのテストユーザー（`member@example.com`、パスワードは `SEED_USER_PASSWORD`）を足し、サンプルチームに所属させる。

| 受け入れ条件 | PR で確認する証拠 |
|---|---|
| 1〜140 文字を投稿でき、先頭に表示される | E2E（オーナーで投稿して一覧の先頭を確認）、スクリーンショット |
| 空・空白だけ・141 文字は不可、140 文字は可 | Vitest（スキーマの境界: 0・1・140・141 文字、空白だけ） |
| メンバーには投稿欄がなく、Action を直接呼んでも拒否 | E2E（メンバーで投稿欄がない）、Vitest または統合テスト（`requireMembership` が `forbidden` を投げる） |
| 新しい順で最大 20 件 | Vitest（並べ替えと件数の関数）、E2E（2 件投稿して順序） |
| 別のチームは見えない | E2E（所属していないチームの URL が 404） |

機能フラグは使わない。切り戻しはアプリを前の版に戻すだけでよい（テーブルは残っても旧版に影響しない）。

## 成功指標

```sql
-- 週ごとのお知らせ投稿数と、投稿したチーム数
SELECT date_trunc('week', "createdAt") AS week,
       count(*) AS announcements,
       count(DISTINCT "organizationId") AS teams
FROM announcement
GROUP BY 1
ORDER BY 1;
```
