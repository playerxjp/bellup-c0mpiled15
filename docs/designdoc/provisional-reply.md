# 仮の案件での返信案

- Issue: #29
- 状態: 実装済み
- 実装: #69（基盤）、#72（照合と記録）、#75（AI と検証）、#93（返信画面と E2E）

> #29 は要望メモ #27 の質問に回答がないまま、各問いの推奨を仮決めとして作られた。この設計メモで判断を仰いだ点は、2026-12-05 に依頼者の回答で決めた（末尾の「決めたこと」）。

## 背景と目的

#24（設計メモ [reply-draft.md](reply-draft.md)）では、返信対象の相手が登録済みの相手に一致しないか、その相手に案件がないと「登録済みの案件が見つかりません」と表示し、返信案を作らない。そのため、新しい依頼（例: 戸上さんから LinkedIn でハッカソンの審査員の依頼）や未登録の相手からの相談には bellup で返信できない。

この機能では、一致しないときも「仮の案件」として返信案を作る。何が分かっていて何が確認待ちかを示し、参加の意向を伝えても、確認していない参加や日程は約束しない。経緯は #23・#27、受け入れ条件は #29 にある。

この設計メモは #24 の流れ（照合 → 生成 → 検証 → 記録）の上に分岐を足すもので、reply-draft.md の決定は変えない。reply-draft.md と食い違って見える点は、この設計メモの「#24 から変わる振る舞い」に挙げたものだけで、それ以外は reply-draft.md に従う。

## 採用した方法と理由

### 照合の結果を 3 つに分ける

reply-draft.md の照合の規則（メールアドレス → 名前 → 最初に現れる相手）はそのまま使う。結果を次の 3 つに分ける。

| 照合 | AI に渡す案件 | 結果 |
|---|---|---|
| 相手が一致し、案件が 1 件以上 | その相手の案件すべて（#24 と同じ） | AI が案件を選べば `matched`（#24 の流れ）。どの案件にも当てはまらないと判断したら `provisional`（#29 の (a)） |
| 相手が一致し、案件が 0 件 | なし | `provisional`（(a) の、相手に案件がない場合）。相手とクライアントは登録済みの値を表示する |
| 相手が一致しない | なし | `provisional`（(b)）。クライアント名・相手の名前・立場は AI が本文から推測する |

- 判定は生成と同じ 1 回の AI 呼び出しで行う。判定だけを先に呼ぶと 2 回になり、30 秒に収まりにくいため。
- 案件のある相手で AI が `provisional` を選んだときは、AI には資料を渡しているが、根拠に使えるのは返信対象と指示だけにする（下の検証で拒否する）。#29 の「仮の案件のときは組織の資料を参照しない」を、表示と記録の上で守る。
- 照合した相手が組織の外に出ないことは #24 のまま（照合は `organizationId` で絞った相手だけ）。

選ばなかった案:

- **相手に案件があれば必ず 1 件を選ばせ、利用者が「新しい案件として扱う」を押したときだけ仮にする**（#27 の質問 3 の B）: 仮決めで A（AI が判断）を採った。
- **判定と生成を 2 回に分ける**: 30 秒の制限と費用のため。

### AI の出力: #24 の形に、仮の案件と推測した相手を足す

reply-draft.md の `modelOutputSchema` に、null を取れる項目を足す。#24 の項目の意味は変えない。

```ts
{
  projectId: string | null;          // null = どの案件にも当てはまらない（仮の案件）
  citations: { id: string; sourceId: string; quote: string }[];
  segments: { text: string; citationIds: string[] }[];
  provisional: {                     // projectId が null のときだけ
    projectName: string;             // 例「c0mpiled-15 審査員参加」
    projectSummary: string;          // 例「ハッカソンの審査員としての参加」
    known: { text: string; citationIds: string[] }[];  // 分かっていること
    pending: string[];               // 確認待ち
  } | null;
  inferredContact: {                 // 相手が未登録のときだけ。読み取れない項目は null
    clientName: string | null;
    contactName: string | null;
    contactTitle: string | null;
  } | null;
}
```

- 仮の案件のとき、引用元の `sourceId` は決まった 2 つの値だけにする。`reply_target`（返信対象）と `instruction`（返信の指示。指示が空なら使えない）。
- プロンプトに足す指示:
  - 候補の案件があっても、本文がどれにも当てはまらなければ `projectId` を null にし、`provisional` を埋める（初回の生成だけ。案件を選び直したときは null を許さない）
  - 仮の案件では、分かっていること・返信案の根拠に使えるのは返信対象と指示だけ
  - 指示に「確認する」と書かれたこと（例「日程を確認する」）は確認待ちに入れる
  - 参加する・引き受ける・日時・金額・条件を確定させる文は書かない。意向と「確認して改めて連絡する」に留める。ただし指示がはっきり確定を求めたとき（例「参加すると伝えて」）は、指示を根拠にして書いてよい
  - 相手の名前が分からなければ宛名を書かない
  - 相手が未登録なら `inferredContact` を埋め、読み取れない項目は null にする

### サーバーでの検証（仮の案件）

`projectId` が null の出力は、#24 の `validateModelOutput` ではなく、新しい `validateProvisionalOutput` で検証する。1 つでも満たさなければ #24 と同じく生成の失敗として扱う（「返信案を作れませんでした。もう一度お試しください」）。

- `provisional` が null でなく、`projectName` が空でない
- `citations[].sourceId` が `reply_target` か `instruction`（指示が空なら `reply_target` だけ）
- `quote` が返信対象か指示の部分文字列（前後の空白だけ除いて完全一致。#24 と同じ）
- `segments[].citationIds`・`known[].citationIds` が `citations` にある。`known` の各項目は根拠を 1 つ以上持つ
- 日付・金額のパターンを含む文に根拠がない、ということがない（#24 と同じ判定を使う）
- **確定の言い方を含む文が、指示の引用を根拠に持たない、ということがない**（`unsupported_commitment`）。確定の言い方は狭いパターンの一覧にする（例: 「参加します」「出席します」「引き受けます」「お引き受けします」「確定します」、`I will attend`・`I'll attend`・`I confirm`・`I will join`・`I'll be there`・`I accept`）。返信対象の引用（依頼文）は確定の根拠にならない
- 初回の生成でないとき（案件を選び直したとき）は、`projectId` が null の出力を拒否する

確定の言い方の検証は仮の案件のときだけ行い、#24 の `matched` の検証は変えない。

①② の番号は #24 と同じく、返信案の中で初めて使われた順に振り、続けて「分かっていること」で初めて使われた順に振る。どちらにも使われなかった引用は捨てる。

### 表示する相手とクライアント

| 場合 | クライアント名 | 相手の名前・立場 |
|---|---|---|
| 相手が一致（`matched`・`provisional` とも） | 登録済みの値 | 登録済みの値 |
| 相手が一致しない | 推測した値に「推測」、読み取れなければ「不明」 | 同左 |
| 相手が一致せず、「既存の案件を選ぶ」で案件を選んだ | 選んだ案件のクライアント（登録済み） | 推測した値に「推測」、読み取れなければ「不明」 |

この画面ではどれも直せない（登録は #25・#30）。

### 「既存の案件を選ぶ」

- 仮の案件の結果に「既存の案件を選ぶ」を出す。候補は**組織のすべての案件**（クライアント名・案件名の順）。#24 の「案件を選び直す」（照合した相手の案件だけ）とは別の操作にする。
- 選ぶと、その案件だけを候補にして #24 の流れで作り直す（その案件の資料を根拠にし、`projectId` が null の出力は拒否）。仮の案件の表示と「分かっていること／確認待ち」は消える。
- 選び直しは**新しい記録**にする（#24 で案件を選び直したときと同じく、生成ごとに 1 行）。仮の案件の記録は残る。2 つの記録を結ぶ列は作らない（要るなら後で null を取れる列を足すだけで済む）。
- 組織の外の案件 ID を渡されたら `notFound()`（#24 と同じ）。

### テストで AI の応答を差し替える

reply-draft.md の方法（Cookie `bellup_ai_stub=1`、本番では使わない、スタブの応答もサーバーの検証を通す）に、次を足す。

- 候補の案件が 0 件のとき、または指示が仮の案件用の決まった文のとき、スタブは仮の案件の応答を返す。決まった文は `provisional-examples.ts` に置く（戸上さんの例の指示「日程を確認する。ぜひ出たいけど、ちょっと待って」と、案件のある相手で仮にするための `__provisional__`）。
- 仮の案件の応答は、渡された返信対象と指示の本文から引用を作る。返信対象に相手の名前が含まれなければ宛名を書かない。
- `__provisional_commit__` は、根拠のない確定の言い方を含む応答を返す（サーバーが拒否し、生成の失敗になることを E2E で確かめる）。

### 実際の AI の出力を確かめるスクリプト

`apps/web/scripts/check-provisional-reply.ts`。reply-draft.md の `check-reply-draft.ts` と同じく、`AI_PROVIDER`（PR #65。未設定なら OpenAI）で選んだ AI の API キー（`OPENAI_API_KEY` か `ANTHROPIC_API_KEY`）を設定した手元で人が PR の前に実行し、CI では実行しない。キーがなければ理由を表示して終わる。実行方法も `check-reply-draft.ts` に合わせ、依存と `package.json` の script は足さない。DB は使わず、プロンプトの材料を固定で渡す。

- 固定の入力（`provisional-examples.ts`）を 3 回ずつ生成する
  - 戸上さんの日本語版（シードと同じく、登録済みで案件 0 件の相手として渡す）
  - 戸上さんの英語版（同上）
  - 差出人の名前がない日本語の依頼（相手は未登録として渡す）
- 表示すること
  - `provisional` になったか、サーバーの検証（`validateProvisionalOutput`）が通るか
  - 確定の言い方（上の一覧）が入らないか
  - 参加の意向と、確認して改めて連絡する旨が入るか（日本語は「参加したい」「改めて」、英語は `love to`・`would like to` と `confirm`・`get back` などで判定する）
  - 返信対象と同じ言語か
  - 確認待ちに日程・予定の項目があるか
  - 名前のない例で宛名がないか
  - 生成にかかった秒数

## 画面

`/reply` の表（reply-draft.md の「画面」）に次の状態を足し、「相手・案件が見つからない」の行は使わなくなる。

| 状態 | 表示 | 次に取れる操作 |
|---|---|---|
| 仮の案件で生成できた | 上部に目立たせて「登録済みの案件はありません（仮の案件）」。クライアント名・相手の名前と立場（未登録なら「推測」「不明」付き）。仮の案件名と概要（「仮」付き）。「分かっていること」（各項目に ①② ）と「確認待ち」の箇条書き。「この返信で参照したソース」（返信対象と指示だけ）。①② 付きの返信案と、コピーする文。「返信案をクリップボードにコピーしました」 | ①② を選ぶ、「既存の案件を選ぶ」、コピーする文を直して「コピー」 |
| 「既存の案件を選ぶ」を開いた | 組織の案件の一覧（「クライアント名・案件名」） | 選ぶと作り直す |
| 既存の案件を選んで作り直した | #24 の「生成できた」と同じ。相手が未登録なら相手の欄は「推測」「不明」付き | #24 と同じ |
| 根拠のない確定の言い方で検証に失敗した | #24 の「生成に失敗した」と同じ | もう一度生成する |

- ①② を選ぶと、「分かっていること」の番号からも対応するソースが強調される。
- 「この返信で参照したソース」の返信対象・指示は、種類の代わりに「返信対象」「返信の指示」と表示し、引用した部分を示す。
- 自動コピー、コピーする文の編集、`Fictional demo data` の表示は #24 と同じ。

## API

Server Action `generateReplyDraft(input)`（reply-draft.md の API）に足す。

- 入力に `projectScope`（`"contact"`／`"organization"`、既定 `"contact"`）を足す。`projectId` と一緒に使う。
  - `"contact"`: #24 の「案件を選び直す」。照合した相手の案件でなければ `notFound()`（#24 のまま）
  - `"organization"`: 「既存の案件を選ぶ」。同じ組織の案件でなければ `notFound()`
- 成功時の `draft` に足すもの（下の「型」）: 照合の結果、相手・クライアントが登録済みか推測か、仮の案件の情報、「既存の案件を選ぶ」の候補
- 利用者に見せる理由のうち `no_match` は返さなくなる（型からは消さない）。ほかは #24 のまま

`recordReplyCopy` は変えない。

### 型と関数（基盤でシグネチャを決める）

| ファイル | 変更 |
|---|---|
| `schema.ts` | `modelOutputSchema` に `projectId` の null、`provisional`・`inferredContact` を足す。`generateReplyDraftInputSchema` に `projectScope`。`REPLY_TARGET_SOURCE_ID = "reply_target"`・`INSTRUCTION_SOURCE_ID = "instruction"`。`replyDraftMatchStatusSchema`（`matched`／`provisional`）・`replyDraftSourceOriginSchema`（`source`／`reply_target`／`instruction`）。画面の文言の定数（「登録済みの案件はありません（仮の案件）」「仮」「推測」「不明」「分かっていること」「確認待ち」「既存の案件を選ぶ」） |
| `types.ts` | `ReplyContext`（下）、`ProjectChoice`（`{ id, name, clientName }`）。`NumberedSource` に `origin` を足し `kind` を `SourceKind \| null` に。`ReplyDraftView` に `matchStatus`・`provisional`・`projectChoices` を足し、`client`・`contact` に `status`（`registered`／`inferred`）と null の値、`project.id` を `string \| null` に |
| `match.ts` | `loadReplyContext(db, organizationId, text): Promise<ReplyContext>`、`loadProjectChoices(db, organizationId): Promise<ProjectChoice[]>`、`loadOrganizationProject(db, organizationId, projectId): Promise<(CandidateProject & { client: { id: string; name: string } }) \| null>` |
| `record.ts` | `ReplyDraftRecord` に `matchStatus`・`contactInferred`・`knownItems`・`pendingItems` を足し、`contactId`・`projectId`・`clientName`・`contactName` を null 可に。`sources[]` に `origin` を足し、`sourceId`・`kind` を null 可に |
| `prompt.ts` | `ReplyPromptInput` の `client`・`contact` を null 可に、`allowProvisional: boolean` を足す（基盤 #69 では省略可・省略は false にした。#24 の呼び出し元の `scripts/check-reply-draft.ts` が基盤の触ってよい範囲の外のため） |
| `provisional.ts`（新規） | `buildProvisionalSources(targetText, instruction)`、`validateProvisionalOutput(output, { targetText, instruction })`（`{ ok: true }` か `{ ok: false, reason }`）、`findUnsupportedCommitment(segments, citations)`、`COMMITMENT_PATTERNS`、`numberProvisionalCitations(output, sources)`（`{ sources, segments, known }`） |
| `provisional-examples.ts`（新規） | 戸上さんの日本語版・英語版、名前のない依頼の `{ targetText, instruction }`。スタブ・スクリプト・Vitest・E2E で共有する |

```ts
type ReplyContext =
  | { kind: "matched"; candidates: MatchCandidates }                          // 相手が一致し、案件が 1 件以上
  | { kind: "contact_only"; client: { id: string; name: string };
      contact: { id: string; name: string; title: string | null } }          // 相手が一致し、案件が 0 件
  | { kind: "unknown" };                                                      // 相手が一致しない
```

`loadMatchCandidates` は `loadReplyContext` に置き換え、使われなくなったら消す。`service.ts` の `createReplyDraft` は、照合 → 生成 → 検証（`projectId` が null なら `validateProvisionalOutput`、そうでなければ #24 の `validateModelOutput`）→ 記録 の順のまま、分岐を足す。

## データ

```prisma
enum ReplyDraftMatchStatus {
  matched     // 登録済みの案件で作った（#24）
  provisional // 仮の案件で作った（#29）
}

enum ReplyDraftSourceOrigin {
  source       // 登録済みの資料（#24）
  reply_target // 返信対象
  instruction  // 返信の指示
}

model ReplyDraft {
  // 既存の列は reply-draft.md のまま。次の 2 列だけ NULL を許す
  clientName      String?               // NULL = 不明（相手が未登録で読み取れなかった）
  contactName     String?               // 同上
  // 足す列
  matchStatus     ReplyDraftMatchStatus @default(matched)
  contactInferred Boolean               @default(false) // クライアント名・相手の名前・立場が AI の推測か
  knownItems      Json?                 // 分かっていること { text, refs }[]。仮の案件のときだけ
  pendingItems    Json?                 // 確認待ち string[]。仮の案件のときだけ
}

model ReplyDraftSource {
  // 既存の列は reply-draft.md のまま。kind だけ NULL を許す
  kind   SourceKind?            // origin が source のときだけ値がある
  // 足す列
  origin ReplyDraftSourceOrigin @default(source)
}
```

- 仮の案件のときの各列
  - `matchStatus = provisional`、`projectId = NULL`
  - `projectName`・`projectSummary` に仮の案件名・概要を入れる（reply-draft.md の「表示したものの写し」の考え方のまま。`matchStatus` で仮と分かる）
  - 相手が一致したとき: `contactId` と登録済みの値の写し、`contactInferred = false`
  - 相手が一致しないとき: `contactId = NULL`、推測した値（読み取れなければ NULL）、`contactInferred = true`
  - `reply_draft_source` には返信対象・指示の引用を `origin = reply_target`／`instruction`、`sourceId = NULL`、`kind = NULL`、`name` は「返信対象」「返信の指示」で入れる
  - `sourceCount` は `origin = source` の件数（仮の案件では 0）。#24 の「資料の根拠を含む割合」の意味を変えないため
- 「既存の案件を選ぶ」で作り直した記録は `matched`。相手が未登録なら `contactInferred = true` で、クライアント名は選んだ案件のクライアント（推測ではないが、相手の値と区別する列は持たない。クライアントは `projectId` から分かる）
- 仮の案件・推測した相手は `client`・`contact`・`project` のテーブルに作らない
- `kind` が NULL になるのは `origin` が `source` 以外のときだけ。これは DB の制約にせず、`record.ts` で守る（Vitest で確かめる）
- **マイグレーションと互換性**
  - 列を足す（既定値あり）か、NOT NULL を外すだけ。既存の行は `matched`・`false`・`source` になり、移行は要らない
  - 旧版のアプリは新しい列を書かないので既定値が入り、NOT NULL を外しても書き込みに影響しない。マイグレーションを先に当ててよい
  - 切り戻しで Web を前の版に戻しても、旧版は記録を一覧しない（#24 で参照の画面を作らない）ので、NULL の行を読んで壊れることはない
- **並行する設計との衝突。** #28（その場で参考資料を追加）と #30（登録の画面）の基盤も `schema.prisma` の同じモデル（`ReplyDraftSource` など）を変える見込み。基盤どうしは同時にマージせず、#30 → #29 → #28 の順にマージする（下の「決めたこと」の 4）。後からマージする方が main を取り込み、マイグレーションを作り直して（タイムスタンプが最新になるように）から出す。同じ列・enum の値を足すことになったら止まって聞く

### シード

reply-draft.md のシードに足す（何度実行しても重複しない、`upsert`）。

| 組織 | クライアント | 相手 | 案件 | 資料 |
|---|---|---|---|---|
| サンプルチーム | c0mpiled | 戸上（`togami@c0mpiled.example`、立場なし） | なし | なし |

- 戸上さんは「登録済みの相手で、案件が 0 件」の例（#29 の (a)）になり、デモでも必ず仮の案件になる。案件のある相手で仮にする例は、佐藤さんにスタブの `__provisional__` を使って E2E で確かめる。
- 戸上さんの英語版の返信対象には、差出人のメールアドレス `togami@c0mpiled.example` を含める（名前の照合は「戸上」の文字で行うため、英語の `Togami` では一致しない）。
- 「相手が未登録」の例は、シードにない差出人（例 `mori@example.org`）の返信対象で作る。
- 他の組織（`other-team`）には戸上さんを入れない。

## 検証と公開

| 受け入れ条件（#29） | PR で確認する証拠 | 実装タスク |
|---|---|---|
| 未ログインでは使えず、仮の案件の返信案も作れない | #24 の E2E（未ログインで `/reply` → `/login`）のまま。仮の案件用の新しい入口は作らない | — |
| 照合と「既存の案件を選ぶ」の候補は自分の組織のものだけ | Vitest（`loadReplyContext`・`loadProjectChoices`・`loadOrganizationProject` が `organizationId` で絞る）、E2E（候補に「別チームの案件」が出ない） | 2・4 |
| 案件に当てはまれば #24 と同じ流れ | #24 の E2E（B社の例）が通り続ける、Vitest（`createReplyDraft` の `matched`） | 4 |
| 相手が一致し、どの案件にも当てはまらない（0 件を含む）と仮の案件。相手は登録済みの値 | Vitest（`loadReplyContext` の `contact_only`、`createReplyDraft` の分岐）、E2E（戸上さんの例、佐藤さんに `__provisional__`） | 2・4 |
| 相手が一致しないと仮の案件。「登録済みの案件が見つかりません」は出ない | Vitest（`unknown`）、E2E（未登録の差出人）、#24 の E2E の `no_match` の確認を書き換える | 2・4 |
| 上部に「登録済みの案件はありません（仮の案件）」 | E2E | 4 |
| 仮の案件名・概要に「仮」、直せない | E2E | 4 |
| 未登録の相手は「推測」／「不明」、直せない | E2E（未登録の差出人で、名前は「推測」、立場は「不明」） | 4 |
| 名前が分からなければ宛名を書かない | Vitest（スタブ）、`check-provisional-reply.ts`（名前のない例） | 3 |
| 「分かっていること」に根拠番号、「確認待ち」に指示の「確認する」 | Vitest（`validateProvisionalOutput` が根拠のない `known` を拒否、`numberProvisionalCitations`）、E2E（戸上さんの例で「当日の予定」などが確認待ちに出る）、`check-provisional-reply.ts` | 3・4 |
| 資料を参照せず、ソースは返信対象と指示だけ | Vitest（`reply_target`・`instruction` 以外の `sourceId` を拒否）、E2E（ソース欄に「返信対象」「返信の指示」だけ） | 3・4 |
| 確定の文は根拠があるときだけ。なければ意向と「確認して改めて連絡」、日付・金額・条件は「確認中」 | Vitest（`findUnsupportedCommitment`、日付のパターン）、E2E（`__provisional_commit__` で生成の失敗）、`check-provisional-reply.ts` | 3・4 |
| CI と E2E は AI を差し替える | E2E がスタブで通る | 3・4 |
| 実際の AI の出力を戸上さんの日本語版・英語版で確かめるスクリプト | 人が `check-provisional-reply.ts` を実行した結果を PR に貼る | 3 |
| 「既存の案件を選ぶ」で #24 の流れで作り直し、仮の表示が消える | Vitest（`projectScope: "organization"`、組織の外は `project_not_found`）、E2E（戸上さんの例から「B社・パイロット導入」を選ぶ） | 2・4 |
| 記録に照合の結果、仮の案件名・概要、推測した相手、分かっていること・確認待ちを保存 | Vitest（`saveReplyDraft` に渡す値と `create` の引数） | 2 |
| 仮の案件・推測した相手は案件・相手のテーブルに作られない | Vitest（`createReplyDraft` が `client`・`contact`・`project` に書かない） | 4 |
| 戸上さんの例をテストとシードで使え、`Fictional demo data` を表示 | `provisional-examples.ts`、シードを 2 回実行して件数が変わらないこと、E2E | 1・4 |

- **人が行うこと。** 実装タスク 3 のマージ前と公開前に `check-provisional-reply.ts` を実行する（`AI_PROVIDER` で選んだ AI の API キーが要る）。
- **機能フラグ** は使わない（#24 と同じく、デスクトップアプリを配るまで利用者に届かない）。
- **切り戻し** は Web を前の版に戻す。列は残っても旧版に影響しない。

### #24 から変わる振る舞い

reply-draft.md は変えず、ここに挙げる。#29 の実装 PR では reply-draft.md を直さない（#28・#30 の設計と衝突しないように。下の「決めたこと」の 3）。

- 相手が一致しない・案件がないときに「登録済みの案件が見つかりません」を出さず、仮の案件で返信案を作る（reply-draft.md の照合の 4、画面の「相手・案件が見つからない」の行、API の `no_match`）
- 照合の 4 で「AI は呼ばない」としていたが、仮の案件では AI を呼ぶ
- `reply_draft.clientName`・`contactName`・`reply_draft_source.kind` の NOT NULL を外す

## 実装の分割

| 順 | Issue | 内容 | 触ってよい範囲 | 依存 |
|---|---|---|---|---|
| 1 | #53 | 基盤: Prisma のスキーマとマイグレーション、シード（戸上さん）、zod スキーマと Vitest、型と新しい関数のシグネチャ（中身は `throw new Error("not implemented")`）、`provisional-examples.ts`、型の変更でコンパイルが通らなくなる既存の箇所の最小の修正 | `apps/web/prisma/**`, `apps/web/src/features/reply-draft/{schema,types,provisional,provisional-examples}.ts` と `schema.test.ts`, 2・3 のファイルのシグネチャだけ, 型の変更に伴う `apps/web/src/features/reply-draft/**`・`apps/web/src/app/reply/**` のコンパイルの修正だけ | #33・#34・#37、#47（#30 の基盤） |
| 2 | #54 | 照合と記録: `loadReplyContext`・`loadProjectChoices`・`loadOrganizationProject`、`saveReplyDraft` の新しい列 | `apps/web/src/features/reply-draft/{match,record}.ts` と各 `*.test.ts` | 1 |
| 3 | #55 | AI と検証: 仮の案件のプロンプト、`validateProvisionalOutput`・`findUnsupportedCommitment`・`numberProvisionalCitations`、スタブ、確認用スクリプト | `apps/web/src/features/reply-draft/{prompt,provisional,stub}.ts` と各 `*.test.ts`, `apps/web/scripts/check-provisional-reply.ts` | 1 |
| 4 | #56 | 返信画面と Server Action と E2E: `createReplyDraft` の分岐、`projectScope`、仮の案件の表示と「既存の案件を選ぶ」、E2E | `apps/web/src/app/reply/**`, `apps/web/src/features/reply-draft/service.ts` と `service.test.ts`, `tests/e2e/provisional-reply.spec.ts`, `tests/e2e/reply-draft.spec.ts`（`no_match` の確認の書き換えだけ） | 1・2・3 |

- 1 は #24 の実装（#33・#34・#37）がすべてマージされてから始める。型を変えると、それらの PR がコンパイルできなくなるため。#30 の基盤のマージも待つ（基盤は #30 → #29 → #28 の順）。
- 2・3 は 1 のマージ後に並列に渡す。4 は 2・3 のマージ後。
- どの実装タスクも依存（`package.json`・`pnpm-lock.yaml`）を足さない。足す必要が出たら止まって聞く。
- `apps/desktop/**` は触らない。
- #28 の実装も `apps/web/src/app/reply/**`・`service.ts`・`prompt.ts`・`stub.ts` を触る見込み。#28 と #29 の同じ番号どうし（基盤どうし、画面どうし）は同時に渡さず、#29 を先にする。1 は #30 の基盤のマージ後に始める（下の「決めたこと」の 4）。

## 成功指標

#29 の SQL は `reply_draft."copiedAt"` を使っているが、reply-draft.md でコピーは `reply_draft_copy` に 1 行ずつ記録すると決まった。また生成直後に自動でコピーするので、「コピーされた割合」はほぼ 100% になる（reply-draft.md の決めたこと 5）。#24 に合わせて「手直ししてコピーした割合」を見る（下の「決めたこと」の 2）。

```sql
-- 週ごとの、仮の案件で作った返信案の数、全体に占める割合、手直ししてコピーした割合
SELECT date_trunc('week', d."createdAt")                          AS week,
       count(*) FILTER (WHERE d."matchStatus" = 'provisional')    AS provisional_drafts,
       avg((d."matchStatus" = 'provisional')::int)                AS provisional_share,
       avg((EXISTS (
             SELECT 1 FROM reply_draft_copy c
             WHERE c."replyDraftId" = d.id
               AND c.trigger = 'button'
               AND c.text <> d."generatedText"
           ))::int) FILTER (WHERE d."matchStatus" = 'provisional') AS provisional_edited_copy_rate
FROM reply_draft d
GROUP BY 1
ORDER BY 1;
```

## 決めたこと

2026-12-05 に依頼者の回答で、すべて推奨どおりに決めた。

1. **確定の言い方をサーバーで拒否する。** 狭いパターンの一覧（「参加します」`I will attend` など）を含む文が、指示の引用を根拠に持たなければ生成の失敗にする。#24 の決めたこと 6（根拠のない日付・金額はサーバーで拒否）と同じ考え方。一覧は狭く保ち、取りこぼしは確認用スクリプトで見る。
2. **成功指標の SQL を変える。** 上の SQL にする（`copiedAt` は無く、自動コピーでほぼ 100% になるため、#24 と同じ「手直ししてコピーした割合」に変え、全体に占める割合も見る）。#29 の SQL も合わせて直した。
3. **#24 の成功指標と reply-draft.md。** #24 の SQL に `WHERE d."matchStatus" = 'matched'` を足す。reply-draft.md の該当箇所（照合の 4、画面の「見つからない」の行、`no_match`、成功指標）は、#28・#30 の設計メモがそろってから 1 つの PR でまとめて直す。
4. **#28・#30 との順番は #30 → #29 → #28。** 3 つの機能の基盤（どれも `schema.prisma` を変える）は 1 つずつ、この順にマージし、後の基盤は main を取り込んでマイグレーションを作り直してから出す。#28 と #29 の画面のタスクも同時に渡さず、#29 を先にする。
5. **`clientName`・`contactName` の NOT NULL を外す**（NULL = 不明）。空文字で「不明」を表すと、登録済みの値の空と区別できない。外すだけなら旧版のアプリに影響しない。
6. **戸上さんのシードは、登録済みの相手で案件 0 件**（デモで必ず仮の案件になる）。案件のある相手で AI が「当てはまらない」と判断する例は、スタブで E2E を通す。
7. **「既存の案件を選ぶ」の候補は、組織のすべての案件を上限なしで出す。** 案件が 200 件を超える組織が出てきたら、検索を足す別の issue にする。
