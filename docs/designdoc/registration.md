# 相手・案件・資料の登録

- Issue: #30
- 状態: 実装済み
- 実装: #64（基盤）、#67（クライアントと相手）、#88（クライアントと相手の画面）、#68（案件と資料）、#92（案件と資料の画面）、#98（登録から返信までの E2E）

## 背景と目的

bellup は登録済みの相手・案件・資料を根拠に返信案を作る（#24、`docs/designdoc/reply-draft.md`）。#24 ではこれらをシードで用意するだけなので、実際の案件で使い始めるには、利用者が自分の組織のクライアント・相手・案件・資料を登録し、内容が変わったら直せる必要がある。

この機能では、既存の Web アプリ（Next.js）にクライアント・相手・案件・資料の一覧と登録・編集・削除の画面を作る。受け入れ条件は #30、経緯は #25（要望メモと仮決め）と #23 にある。

- テーブル（`client`・`contact`・`project`・`project_contact`・`source`）は #24 の基盤（#38）で作られ、main にある。この設計メモはその上に画面と Server Action を足し、テーブルには作成者の列だけを足す（「データ」）。
- `reply-draft.md`（決定）の照合・生成・記録の決まりは変えない。この設計メモが #24 の前提にしていること（記録は写しを持つ、1 回の生成で送る資料は合計 100,000 文字まで）はそのまま使う。
- デスクトップアプリ（`apps/desktop`）は変えない。登録は Web のブラウザーで行う。

## 採用した方法と理由

### 画面: `(registry)` のルートグループに、クライアント → 案件 → 資料の順にたどるページを置く

- `apps/web/src/app/(registry)/` にまとめ、URL にはグループ名を出さない。`layout.tsx` でナビゲーション（「クライアント」へのリンクとログイン中のメールアドレス）と、本番以外での `Fictional demo data` の表示を共通にする。
- 一覧から詳細へたどる。詳細の URL は種類ごとに 1 段（`/projects/<id>` など）にし、親の ID を URL に重ねない。親子の組み合わせが合っているかを URL ごとに確かめずに済み、並列に作るときに範囲を分けやすい。
- 一覧の検索・絞り込みは作らない（#30 の対象外）。並びは名前順（`name` の昇順）。

### 組織と認可: reply-draft と同じ「いまの組織」を使う

- 組織は `reply-draft` の `resolveActiveOrganizationId`（セッションの `activeOrganizationId`、なければ最も古い所属。#33 で実装）で 1 つに決める。組織を切り替える画面は作らない（#24 と同じ）。
- 共通の関数 `requireRegistryContext()`（`(registry)/_lib/context.ts`）が、`requireSession` → いまの組織 → `requireMembership(organizationId, ["owner", "admin", "member"])` の順に確かめ、`{ organizationId, userId }` を返す。ページと Server Action はどちらも最初にこれを呼ぶ（レイアウトだけで確かめない。Server Action はレイアウトを通らないため）。
- 未ログインでページを開いたら `/login?next=<いまのパス>` に移る（`/login` は #35）。Server Action で未ログイン・非所属なら `AuthorizationError` をそのまま投げる（`error.tsx`）。
- 所属が 1 つもないときは「組織に所属していません」とだけ表示する。
- 役割による差はない（#30 の対象外に「役割による権限の差」）。
- **他の組織のもの。** `src/features/registration/` の関数は、ID で読むときも書くときも必ず `{ id, organizationId }` で探す。見つからなければ `not_found` を返し、ページと Action は `notFound()` を呼ぶ。他の組織に同じ ID のものがあるかどうかは利用者に分からない。

### 入力の検証: reply-draft と同じ数え方を zod で書く

- `src/features/registration/schema.ts` に、4 種類の作成・編集の zod スキーマを置き、画面のフォームと Server Action で同じものを使う。
- 文字列は前後の空白を除いてから数える。数え方は reply-draft と同じく JavaScript の文字列長（`.length`）で、zod の `.min()`・`.max()` は使わない（コードポイントで数えるため）。reply-draft の `stringLength` は `schema.ts` の中の関数なので、同じものを registration にも書く（reply-draft のファイルは変えない）。
- 任意の項目（立場・メールアドレス・概要）は、空白だけなら空として扱う。立場・メールアドレスは空なら `null`、概要は空文字で保存する（既存の列の型のまま）。
- メールアドレスは、前後の空白を除いて小文字にそろえてから、形式（`z.email()`）と長さ（254 文字まで）を確かめる。

| 項目 | 必須 | 文字数 | メッセージ（超えたとき／空のとき） |
|---|---|---|---|
| クライアントの名前 | ○ | 1〜100 | 「クライアントの名前は 100 文字までです」／「クライアントの名前を入力してください」 |
| 相手の名前 | ○ | 1〜100 | 「相手の名前は 100 文字までです」／「相手の名前を入力してください」 |
| 相手の立場 | | 0〜100 | 「立場は 100 文字までです」 |
| 相手のメールアドレス | | 0〜254 | 「メールアドレスは 254 文字までです」／形式が違えば「メールアドレスの形式が正しくありません」 |
| 相手のクライアント | ○ | — | 「クライアントを選んでください」 |
| 案件の名前 | ○ | 1〜100 | 「案件の名前は 100 文字までです」／「案件の名前を入力してください」 |
| 案件の概要 | | 0〜1,000 | 「概要は 1,000 文字までです」 |
| 案件の相手 | ○ | 1 人以上 | 「相手を 1 人以上選んでください」 |
| 資料の種類 | ○ | 社内チャット／契約書／提案書 | 「種類を選んでください」 |
| 資料の名前 | ○ | 1〜100 | 「資料の名前は 100 文字までです」／「資料の名前を入力してください」 |
| 資料の本文テキスト | ○ | 1〜20,000 | 「本文は 20,000 文字までです」／「本文を入力してください」 |

### 1 案件あたりの資料の上限: 20 件、本文の合計 100,000 文字

- reply-draft は 1 回の生成で送る資料の本文を合計 100,000 文字までにしている（`SOURCES_TOTAL_MAX_LENGTH`）。登録の側でも 1 案件の本文の合計を 100,000 文字までにして、**案件が 1 つに決まる生成では「参照する資料が多すぎます」にならない**ようにする。
- 件数は 20 件まで。本文の上限（20,000 文字）からは 5 件で合計に届くが、短い社内チャットの抜粋を何件も登録する使い方を考え、画面の一覧が長くなりすぎない数にした。
- 資料を登録・編集するときに、同じ案件のほかの資料と合わせて確かめる（編集では自分の古い本文を除く）。
  - 21 件目: 「1 つの案件に登録できる資料は 20 件までです」
  - 合計が 100,000 文字を超える: 「1 つの案件の資料の本文は合計 100,000 文字までです（いま ◯ 文字）」
- 相手に案件が複数あるときの生成は、候補の案件すべての資料を送るので、合計が 100,000 文字を超えることがある。そのときは reply-draft の決まりどおり「参照する資料が多すぎます」になる（下の「決めたこと」の 2）。

### 重複: アプリで先に確かめ、DB の一意制約を最後の砦にする

- 同じ組織の中で次を保存しない。理由はその項目の欄に表示する。
  - 同じメールアドレスの相手: 「このメールアドレスの相手は登録済みです」（小文字にそろえて比べる。既存の `@@unique([organizationId, email])`）
  - 同じ名前のクライアント: 「この名前のクライアントは登録済みです」（`@@unique([organizationId, name])`）
  - 同じクライアントの中の同じ名前の案件: 「このクライアントに同じ名前の案件があります」（`@@unique([clientId, name])`）
  - 同じ案件の中の同じ名前の資料: 「この案件に同じ名前の資料があります」（`@@unique([projectId, name])`）
- 名前は前後の空白を除いたうえで完全一致で比べる（大文字・小文字、全角・半角は区別する）。DB の一意制約と同じ比べ方にして、アプリと DB で判定がずれないようにする。
- 先に `findFirst` で確かめて理由を返す。同時に保存されて一意制約に当たったとき（Prisma の `P2002`）も、同じ理由に変える。
- メールアドレスのない同姓同名の相手は登録できる。別の組織に同じメールアドレス・同じ名前があっても登録できる（一意制約が組織ごとのため）。

### つながりの決まり: 相手と案件は同じクライアント、案件の相手は 1 人以上

DB では確かめられない（`reply-draft.md` の「データ」で、アプリで確かめると決めた）ので、`src/features/registration/` の関数がトランザクションの中で確かめる。

- **案件を登録・編集する。** 選んだ相手がすべて、選んだクライアントの相手であること。違うものが混ざっていたら `invalid`（「選んだクライアントの相手を選んでください」）。画面でも、クライアントを選ぶと相手の選択肢がそのクライアントの相手に変わる。
- **案件のクライアントを変える。** 相手も新しいクライアントの相手を選び直す（上の確認で足りる）。資料は案件に付いたまま移る。
- **相手のクライアントを変える。** その相手が 1 つでも案件に入っていたら変えられない（「案件に入っている相手のクライアントは変えられません。先に案件から外してください」）。入れたまま変えると、案件と相手のクライアントが食い違うため。
- **相手を削除して、案件の相手が 0 人になる（#30 で設計メモに任された点）。** 削除できず、「この相手しかいない案件があります（案件名…）。先に案件の相手を変えるか、案件を削除してください」と表示する。理由は次のとおり。
  - 案件の相手が 0 人になると、その案件は照合でどの相手からも選ばれず、利用者が気付かないまま返信に使われなくなる。
  - 「相手は 1 人以上」は登録の受け入れ条件なので、削除でもその状態を作らない。配下があるものを削除できない決まり（クライアント・案件）とも同じ考え方になる。
  - 0 人にならない案件については、`project_contact` の行が消えるだけで案件は残る（既存の `onDelete: Cascade`）。
- 相手の削除と案件の相手の編集が同時に起きても 0 人にならないよう、相手の削除は `Serializable` のトランザクションで行う。直列化に失敗したら（Prisma の `P2034`）想定外の例外として投げる（まれなので再試行はしない）。

### 削除: 確認のダイアログを出し、配下があれば理由を表示する

- 詳細の画面の「削除」で、`<dialog>` に「◯◯ を削除しますか。削除すると、以後の照合と返信案の根拠に使われなくなります。過去の返信案の記録は変わりません。」と「削除する」「キャンセル」を出す。「削除する」で Server Action を呼ぶ。
- 配下があるものは削除しない（既存の `onDelete: Restrict` と同じ）。アプリで先に数えて理由を返し、同時に配下が足されて外部キー制約に当たったとき（`P2003`）も同じ理由に変える。
  - クライアントに相手か案件が残っている: 「先に相手と案件を削除してください」（残っているものの件数を添える）
  - 案件に資料が残っている: 「先に資料を削除してください」
- 削除できたら、親の詳細（資料なら案件、案件と相手ならクライアント、クライアントなら一覧）に移る。
- **過去の記録。** `reply_draft`・`reply_draft_source` は写しの列を持ち、相手・案件・資料への参照は `onDelete: SetNull` なので、編集・削除しても過去の記録の内容は変わらない（#38 で実現済み。この機能では変えない）。
- **以後の照合と根拠。** reply-draft は生成のたびに `contact`・`project`・`source` を読むので、編集・削除はそのまま次の生成から効く。キャッシュは持たない。

### #29（仮の案件）からの申し送り: 仮の案件の記録から登録の入力欄を埋める

#30 のコメントで、「#29 が `reply_draft` に保存する仮の案件名・概要・相手の推測から、登録の入力欄を埋められるようにするか」を検討するよう申し送られた。

**今回は作らない**（下の「決めたこと」の 1）。理由は次のとおり。

- 入口がない。返信案の記録を一覧・再表示する画面は #24 の対象外で、#29 の返信画面（デスクトップアプリ）から Web の登録画面へ移る導線もまだ決まっていない。
- #29 の記録の列（仮の案件名・推測した相手など）は #29 の設計で決まる途中で、いま入力欄との対応を決めると #29 の設計と衝突する。

あとで足せるように、作成のフォームは初期値を引数で受け取る形にしておく（`ClientForm` などの `defaultValues`）。#29 がマージされたら、「`/clients/new?fromReplyDraft=<id>` で記録の推測値を初期値にする」別の issue にする想定。

## 画面

ログインしていない人はどのページも `/login?next=<いまのパス>` に移る。他の組織のもの・存在しない ID は `notFound()`（`src/app/not-found.tsx`）。

`/clients`（クライアントの一覧）

| 状態 | 表示 | 次に取れる操作 |
|---|---|---|
| 所属している組織がない | 「組織に所属していません」 | — |
| 0 件 | 「クライアントが登録されていません」、「クライアントを登録」 | 登録する |
| 1 件以上 | 名前と、相手・案件の件数を名前順に並べる | 詳細を開く、登録する |

`/clients/new`・`/clients/<id>/edit`（クライアントの登録・編集）

| 状態 | 表示 | 次に取れる操作 |
|---|---|---|
| 開いた直後 | 名前（編集では今の値）、「保存」「キャンセル」 | 入力して保存する |
| 入力が不正・重複 | 欄の下に理由。入力は残す | 直して保存する |
| 保存できた | クライアントの詳細に移る | — |

`/clients/<id>`（クライアントの詳細）

| 状態 | 表示 | 次に取れる操作 |
|---|---|---|
| 表示 | 名前、作成者・作成日時・更新日時。「相手」（名前・立場・メールアドレス）と「案件」（名前と資料の件数）の 2 つの一覧 | 編集、削除、「相手を登録」（`/contacts/new?clientId=<id>`）、「案件を登録」（`/projects/new?clientId=<id>`）、相手・案件を開く |
| 削除の確認 | ダイアログ | 削除する、キャンセル |
| 配下があって削除できない | 「先に相手と案件を削除してください（相手 ◯ 人、案件 ◯ 件）」 | 配下を削除する |

`/contacts/new?clientId=<id>`・`/contacts/<id>/edit`（相手の登録・編集）

| 状態 | 表示 | 次に取れる操作 |
|---|---|---|
| 開いた直後 | クライアント（選択。`clientId` があれば選んだ状態）、名前、立場（任意）、メールアドレス（任意） | 入力して保存する |
| 入力が不正・重複 | 欄の下に理由 | 直して保存する |
| 案件に入っていてクライアントを変えようとした | クライアントの欄の下に理由 | 戻す |
| 保存できた | 相手の詳細に移る | — |

`/contacts/<id>`（相手の詳細）

| 状態 | 表示 | 次に取れる操作 |
|---|---|---|
| 表示 | クライアント名、名前・立場・メールアドレス、入っている案件、作成者・作成日時・更新日時 | 編集、削除、クライアント・案件を開く |
| この相手しかいない案件があって削除できない | 「この相手しかいない案件があります（案件名…）。先に案件の相手を変えるか、案件を削除してください」 | 案件を開く |

`/projects/new?clientId=<id>`・`/projects/<id>/edit`（案件の登録・編集）

| 状態 | 表示 | 次に取れる操作 |
|---|---|---|
| 開いた直後 | クライアント（選択）、名前、概要（任意）、相手（選んだクライアントの相手のチェックボックス） | 入力して保存する |
| クライアントに相手がいない | 「このクライアントに相手が登録されていません」と相手の登録へのリンク | 相手を登録する |
| 入力が不正・重複・相手が 0 人 | 欄の下に理由 | 直して保存する |
| 保存できた | 案件の詳細に移る | — |

`/projects/<id>`（案件の詳細）

| 状態 | 表示 | 次に取れる操作 |
|---|---|---|
| 表示 | クライアント名、名前・概要、相手の一覧、資料の一覧（種類・名前・本文の文字数）、資料の件数と本文の合計（「資料 3 / 20 件、本文 12,345 / 100,000 文字」）、作成者・作成日時・更新日時 | 編集、削除、「資料を登録」（`/sources/new?projectId=<id>`）、資料を開く |
| 資料があって削除できない | 「先に資料を削除してください」 | 資料を削除する |

`/sources/new?projectId=<id>`・`/sources/<id>/edit`（資料の登録・編集）

| 状態 | 表示 | 次に取れる操作 |
|---|---|---|
| 開いた直後 | 案件名（変えられない）、種類（社内チャット／契約書／提案書）、名前、本文テキスト（貼り付け。いまの文字数を表示） | 入力して保存する |
| 入力が不正・重複・案件の上限を超える | 欄の下に理由 | 直して保存する |
| 保存できた | 資料の詳細に移る | — |

`/sources/<id>`（資料の詳細）

| 状態 | 表示 | 次に取れる操作 |
|---|---|---|
| 表示 | 案件名、種類・名前、本文（改行を保って表示）、作成者・作成日時・更新日時 | 編集、削除、案件を開く |

- 資料は登録した後で別の案件に移せない（案件を変える欄を出さない）。移したいときは新しい案件で登録し直す。
- 作成者が削除されたユーザーなら「—」と表示する。
- `src/app/page.tsx`（トップ）に「クライアント」へのリンクを足す。

## API

Server Action は種類ごとに `actions.ts` に置く（`(registry)/clients/actions.ts` など）。どれも次の順にする。

1. `requireRegistryContext()` で認可し、`{ organizationId, userId }` を得る
2. `schema.ts` の zod スキーマで入力を検証する（失敗は `invalid`）
3. `src/features/registration/` の関数を呼ぶ
4. 成功したら `revalidatePath` で一覧と詳細を更新し、`{ ok: true, id }` を返す（画面が詳細に移る）。`not_found` なら `notFound()` を呼ぶ

| Action | 入力 | 利用者に見せる理由 |
|---|---|---|
| `createClient`・`updateClient` | `name`（編集は `id` も） | `invalid`、`duplicate` |
| `deleteClient` | `id` | `has_children`（相手と案件の件数） |
| `createContact`・`updateContact` | `clientId`・`name`・`title`・`email` | `invalid`、`duplicate`（メールアドレス）、`contact_in_projects`（クライアントを変えようとした） |
| `deleteContact` | `id` | `last_contact_of_project`（案件名の一覧） |
| `createProject`・`updateProject` | `clientId`・`name`・`summary`・`contactIds` | `invalid`（相手が 0 人・別のクライアントの相手を含む）、`duplicate` |
| `deleteProject` | `id` | `has_children`（資料の件数） |
| `createSource`・`updateSource` | `projectId`（作成のみ）・`kind`・`name`・`body` | `invalid`、`duplicate`、`project_source_limit`（件数か本文の合計） |
| `deleteSource` | `id` | — |

- `invalid` と `duplicate` は欄ごとのメッセージ（`fieldErrors: Partial<Record<欄, string>>`）を返す。画面はそれを欄の下に出す。
- 参照先（作成時の `clientId`・`projectId`、案件の `contactIds`）が同じ組織にないときは、ほかの組織のものを指していても `notFound()` にする（存在を知らせない）。
- 一覧と詳細はページ（Server Component）から `src/features/registration/` の読み取り関数を直接呼ぶ。

業務ロジックは `src/features/registration/` に置く。DB を使う関数は Prisma Client（またはトランザクション）を引数で受け取り、Vitest で偽の DB を渡して試す（reply-draft と同じ）。

| ファイル | 関数（基盤でシグネチャを決める） |
|---|---|
| `schema.ts` | 4 種類の作成・編集の zod スキーマ（`clientInputSchema`・`contactInputSchema`・`projectInputSchema`・`sourceInputSchema`）、上限の定数（`NAME_MAX_LENGTH`・`TITLE_MAX_LENGTH`・`EMAIL_MAX_LENGTH`・`SUMMARY_MAX_LENGTH`・`SOURCE_BODY_MAX_LENGTH`・`PROJECT_SOURCES_MAX_COUNT`・`PROJECT_SOURCES_TOTAL_MAX_LENGTH`）とメッセージ（`REGISTRATION_MESSAGES`）、`SourceKind` は reply-draft の `sourceKindSchema` を使う |
| `types.ts` | `Db`、`Actor`（`{ organizationId, userId }`）、一覧と詳細の型（`ClientListItem`・`ClientDetail`・`ContactDetail`・`ProjectDetail`・`SourceDetail`）、結果の型（`MutationResult`・`DeleteResult`・`FieldErrors`） |
| `errors.ts` | `toDuplicateResult(error, field, message)`（`P2002` を `duplicate` に変える。`name` の欄はクライアント・案件・資料でメッセージが違うので、メッセージも渡す）、`isForeignKeyViolation(error)`（`P2003`）、`toInvalidResult(zodError)`（zod の失敗を欄ごとに最初の理由 1 つの `invalid` にする） |
| `clients.ts` | `listClients(db, organizationId)`、`getClient(db, organizationId, id)`、`createClient(db, actor, input)`、`updateClient(db, actor, id, input)`、`deleteClient(db, organizationId, id)` |
| `contacts.ts` | `getContact`、`listContactsOfClient(db, organizationId, clientId)`（案件のフォームの選択肢）、`createContact`、`updateContact`、`deleteContact` |
| `projects.ts` | `getProject`、`createProject`、`updateProject`、`deleteProject`、`checkProjectContacts(contacts, clientId)`（純粋な関数。選んだ相手がすべてそのクライアントのものか） |
| `sources.ts` | `getSource`、`createSource(db, actor, projectId, input)`（案件は作成のときだけ引数で渡す）、`updateSource`、`deleteSource`、`checkProjectSourceLimit({ count, totalLength, body, replacingLength })`（純粋な関数） |

- 読み取り関数は見つからなければ `null`、書き込み関数は `{ ok: false, reason: "not_found" }` を返す。どれも `organizationId` で絞る。
- 作成では `createdById` に `actor.userId` を入れる。編集では変えない。
- 結果の型（`types.ts`）: 作成・編集は `{ ok: true, id }`／`{ ok: false, reason: "not_found" }`／`{ ok: false, reason, fieldErrors }`（`invalid`・`duplicate` と、相手の `contact_in_projects`（`clientId` の欄）、資料の `project_source_limit`（`body` の欄））。削除は成功時に移り先の親の ID（相手・案件は `clientId`、資料は `projectId`）を添え、削除できない理由には件数や案件名を添える。
- 画面の共通（`(registry)/_lib/context.ts`・`_components/`、基盤で作る）: `requireRegistryContext()`、Server Action 用の `requireRegistryActionContext()`（所属がなければ `AuthorizationError("forbidden")`）、ページ用の `requireRegistryPageContext(pathname)`（未ログインなら `/login?next=<pathname>`、所属がなければ `null`）。部品は `FieldError`（欄の理由）、`DeleteDialog`（削除の確認。`deleteXxx.bind(null, id)` を受け取り、削除できなければ Action が返した理由を表示する）、`NoMembership`（「組織に所属していません」）、`RecordStamp`（作成者・作成日時・更新日時）。

## データ

テーブルを足さず、4 つのテーブルに作成者の列を足す。#30 の「作成者・作成日時・更新日時を記録する」のうち、作成日時・更新日時は #38 の `createdAt`・`updatedAt` で足りるが、作成者の列がないため。

```prisma
model Client {
  // 既存の列はそのまま
  createdById String?
  createdBy   User?   @relation("ClientCreatedBy", fields: [createdById], references: [id], onDelete: SetNull)
}

model Contact {
  createdById String?
  createdBy   User?   @relation("ContactCreatedBy", fields: [createdById], references: [id], onDelete: SetNull)
}

model Project {
  createdById String?
  createdBy   User?   @relation("ProjectCreatedBy", fields: [createdById], references: [id], onDelete: SetNull)
}

model Source {
  createdById String?
  createdBy   User?   @relation("SourceCreatedBy", fields: [createdById], references: [id], onDelete: SetNull)
}

model User {
  // 逆側のリレーションだけを足す
  createdClients  Client[]  @relation("ClientCreatedBy")
  createdContacts Contact[] @relation("ContactCreatedBy")
  createdProjects Project[] @relation("ProjectCreatedBy")
  createdSources  Source[]  @relation("SourceCreatedBy")
}
```

- **なぜ NULL を許すか。** 既存の行（シードで作ったもの）には作成者がいない。ユーザーを消しても登録したものは組織に残したいので、`onDelete: SetNull` にする。
- **移行。** 列を足すだけで、既存の行は `NULL` のまま（画面では「—」）。旧版のアプリはこの列を読まないので、マイグレーションを先に当ててよい。切り戻しでも列は残してよい。
- **シード。** 変えない（作成者は `NULL` のまま）。
- `User` に逆側のリレーションを足すので、`pnpm auth:generate` で Better Auth のスキーマと差分がないかを確かめる。
- 一意制約・外部キーの `onDelete`・列の型は変えない。文字数の上限は DB に持たせず zod で確かめる（既存の列と同じ）。
- **並行する設計との衝突。** #28・#29 の基盤も `schema.prisma` とマイグレーションを触る見込み。マイグレーションのディレクトリは別になるので中身は衝突しないが、後からマージする方は main を取り込み、`pnpm db:migrate` を作り直す（タイムスタンプの順を main の最新より後にする）。

## 検証と公開

| 受け入れ条件（#30） | PR で確認する証拠 | 実装タスク |
|---|---|---|
| 未ログインではログインを求め、一覧も操作も使えない | E2E（未ログインで `/clients` → `/login?next=/clients`）、Vitest（`requireRegistryContext` が未ログインで投げる） | 1・4 |
| 役割にかかわらず一覧・登録・編集・削除できる | `requireRegistryContext` が `["owner", "admin", "member"]` を渡すことの Vitest、E2E（シードのユーザーで登録から削除まで） | 1・4・5 |
| 他の組織のものは一覧に出ず、ID を指定しても `notFound()` | Vitest（各関数が `organizationId` で絞り、別の組織の ID で `not_found`／`null`）、E2E（別のチームの「別チームの案件」が一覧に出ない、存在しない ID で 404） | 2・3・4・5 |
| 各項目の文字数の境界（0／1／上限／上限+1、空白だけ） | Vitest（`schema.test.ts` の境界）、E2E（101 文字の名前で理由が出る） | 1・4 |
| メールアドレスの形式・254／255 文字 | Vitest（`schema.test.ts`） | 1 |
| 相手は 1 つのクライアント、案件は同じクライアントの相手を 1 人以上 | Vitest（`checkProjectContacts`、0 人・別のクライアントの相手で `invalid`）、E2E（相手の選択肢が選んだクライアントの相手だけ） | 1・3・5 |
| 資料の種類は 3 つのどれか | Vitest（`schema.test.ts`） | 1 |
| 1 案件あたりの資料 20／21 件、本文の合計 100,000／100,001 文字 | Vitest（`checkProjectSourceLimit` の境界、編集で自分の古い本文を除く） | 3 |
| 重複（メールアドレスの大文字・小文字、クライアント名、案件名、資料名） | Vitest（先の確認と `P2002` の両方で `duplicate`）、E2E（同じメールアドレスを大文字で入れると理由が出る） | 2・3・4 |
| メールアドレスのない同姓同名、別の組織の同じメールアドレスは登録できる | Vitest | 2 |
| 編集・削除が以後の照合と根拠に使われる | E2E（登録した相手・案件・資料で `/reply` の生成に使われ、削除すると「登録済みの案件が見つかりません」になる。AI はスタブ） | 6 |
| 削除は確認のうえ行う | E2E（ダイアログで「キャンセル」なら残り、「削除する」で消える） | 4・5 |
| 配下があるクライアント・案件は削除できない | Vitest（`has_children`、`P2003`）、E2E | 2・3・4・5 |
| 案件の相手が 0 人になる相手の削除はできない | Vitest（`last_contact_of_project`）、E2E（シードに佐藤さんだけの案件がないため、4 ではなく 6 で、画面で作った案件で確かめる） | 2・6 |
| 過去の `reply_draft` は編集・削除で変わらない | #38 のスキーマ（写しの列と `SetNull`）。E2E 6 で、生成した後に資料を削除しても生成が失敗しないことまでを確かめる（記録を見る画面はない） | 6 |
| 作成者・作成日時・更新日時を記録する | Vitest（作成で `createdById` が入り、編集で変わらない）、E2E（詳細に作成者が出る） | 1・2・3・4 |

- **機能フラグ** は使わない。登録画面はログインした組織のメンバーにしか見えず、旧版の画面に影響しない。
- **切り戻し** は Web を前の版に戻す。作成者の列は残っても旧版に影響しない。
- **人が行うこと。** なし（API キーなどの設定は要らない）。

## 実装の分割

| 順 | Issue | 内容 | 触ってよい範囲 | 依存 |
|---|---|---|---|---|
| 1 | #47 | 基盤: 作成者の列のマイグレーション、zod スキーマと境界の Vitest、型と関数シグネチャ（中身は `throw new Error("not implemented")`）、`requireRegistryContext`、`(registry)/layout.tsx` と共通の部品（欄の理由の表示、削除の確認ダイアログ） | `apps/web/prisma/schema.prisma`, `apps/web/prisma/migrations/**`（新しいディレクトリ 1 つ）, `apps/web/src/features/registration/{schema,types,errors}.ts` と `schema.test.ts`・`errors.test.ts`, 2・3 の各ファイルのシグネチャだけ, `apps/web/src/app/(registry)/{layout.tsx,_lib/**,_components/**}` | なし（#38 はマージ済み） |
| 2 | #48 | クライアントと相手の業務ロジック: 一覧・詳細・作成・編集・削除、重複、案件に入っている相手のクライアント変更と、最後の相手の削除の禁止 | `apps/web/src/features/registration/{clients,contacts}.ts` と各 `*.test.ts` | 1 |
| 3 | #49 | 案件と資料の業務ロジック: 一覧・詳細・作成・編集・削除、同じクライアントの相手の確認、1 案件あたりの資料の上限 | `apps/web/src/features/registration/{projects,sources}.ts` と各 `*.test.ts` | 1 |
| 4 | #50 | クライアントと相手の画面と Server Action と E2E、トップからのリンク | `apps/web/src/app/(registry)/{clients,contacts}/**`, `apps/web/src/app/page.tsx`（リンク 1 つ）, `tests/e2e/registration-clients.spec.ts` | 1・2・#33 |
| 5 | #51 | 案件と資料の画面と Server Action と E2E | `apps/web/src/app/(registry)/{projects,sources}/**`, `tests/e2e/registration-projects.spec.ts` | 1・3・#33 |
| 6 | #52 | 登録から返信までの E2E: 画面で登録した相手・案件・資料が返信案の照合と根拠に使われ、削除すると使われなくなる | `tests/e2e/registration-to-reply.spec.ts` | 4・5・#37 |

- 1 はすぐ渡せる。2・3 は 1 のマージ後に並列に渡す。4 は 2 の、5 は 3 のマージ後（4 と 5 は並列にできる）。
- 4・5 は画面を実際に動かすので、いまの組織を決める `resolveActiveOrganizationId`（#33）のマージも待つ。1 はシグネチャを呼ぶだけで、Vitest では差し替えるので #33 を待たない。
- 未ログインの E2E は「`/login?next=...` に移る」ことだけを見るので、`/login` の画面（#35）は待たない。
- 1 だけが Prisma を触る。#28・#29 の基盤と同時期になるので、後からマージする方がマイグレーションを作り直す（「データ」の最後）。
- 5 の E2E は、クライアントと相手を新しく作らず、シードの B社・佐藤さんを使う（4 の画面を待たないため）。その下にテストごとに一意の名前（例 `E2E 案件 <時刻>`）で案件と資料を作り、最後に消す。
- E2E はシードのユーザーのセッションを使う。ログインの試行は 1 分 5 回までで、最後の試行から 60 秒あくまで数え直さないため、Playwright の `setup` プロジェクト（`tests/e2e/auth.setup.ts`）が E2E の最初に 1 回だけログインしてセッションを保存し、ログインが要る spec は `test.use({ storageState: SEED_SESSION_FILE })` で使い回す（#50 で決めた）。シードの member（`member@example.com`）のセッションも同じ setup が 1 回だけ作り、member で確かめる spec は `SEED_MEMBER_SESSION_FILE` を使う（#118）。4 と 5 の E2E は互いのデータに触れないよう、名前に spec ごとの接頭辞を付け、シードのデータは削除しない。
- どの実装タスクも依存を足さない（`package.json`・`pnpm-lock.yaml` を触らない）。足す必要が出たら止まって聞く。
- reply-draft のファイルは変えない。`resolveActiveOrganizationId` と `sourceKindSchema` を import するだけ。

## 成功指標

#30 の仮の SQL を、#38 で決まったテーブル名（`project`・`source`・`reply_draft_source."sourceId"`）に合わせて直した。「根拠に使われた」は、その案件に登録した資料が `reply_draft_source` で引用されたことで見る（`reply_draft."projectId"` だけでは、資料を引用しなかった返信案も数えてしまうため）。

```sql
-- 資料が 1 件以上ある案件のうち、直近 4 週に登録した資料が返信案の根拠に使われた案件の割合
SELECT avg((EXISTS (
         SELECT 1
         FROM reply_draft_source rs
         JOIN reply_draft rd ON rd.id = rs."replyDraftId"
         JOIN source s       ON s.id  = rs."sourceId"
         WHERE s."projectId" = p.id
           AND rd."createdAt" >= now() - interval '28 days'
       ))::int) AS used_project_rate
FROM project p
WHERE EXISTS (SELECT 1 FROM source s WHERE s."projectId" = p.id);
```

- 資料を削除すると `reply_draft_source."sourceId"` は `NULL` になるので、削除した資料の利用は数えない（今ある資料が使われているかを見る指標なので、それでよい）。

## 決めたこと

検討中の点は、2026-12-05 に依頼者の回答（すべて推奨どおり）で次のとおり決めた。

1. **#29 の仮の案件から入力欄を埋めるか。** 今回は作らない。入口（記録の画面や返信画面からの導線）がなく、#29 の記録の列も決まる途中のため。#29 がマージされたら別の issue にする。作成のフォームは初期値を受け取れる形にしておく。
2. **1 案件あたりの資料の上限。** 20 件、本文の合計 100,000 文字（reply-draft が 1 回の生成で送る上限と同じ）。案件が 1 つに決まる生成では上限に当たらない。相手に案件が複数あると候補の資料の合計が 100,000 文字を超えることがあり、そのときは reply-draft の決まりどおり「参照する資料が多すぎます」になる。これを避けたいなら、reply-draft 側で「候補が複数で超えるときは案件を選ばせる」などの変更が要る（#24 の範囲）。
3. **案件の相手が 0 人になる相手の削除。** 削除できず、先に案件の相手を変えるか案件を削除するよう表示する。代わりに「案件から外して削除し、相手 0 人の案件を残す」こともできるが、その案件は照合で選ばれなくなり、利用者が気付きにくい。
4. **案件に入っている相手のクライアントの変更。** できない（先に案件から外す）。#30 に書かれていないが、案件と相手のクライアントが食い違わないようにするため。
5. **名前の重複の比べ方。** 前後の空白を除いた完全一致（大文字・小文字、全角・半角を区別する）。DB の一意制約と同じにするため。「Ｂ社」と「B社」を同じものとして扱いたい場合は、正規化した列と一意制約を足す変更が要る。
6. **作成者の列を足すこと。** 足す（`createdById`、NULL 可、ユーザーを消したら NULL）。#38 のテーブルに作成者の列がなく、#30 の受け入れ条件「作成者を記録する」を満たせないため。更新者は記録しない（#30 は作成者だけ）。
