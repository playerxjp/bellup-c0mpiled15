# 根拠付きの返信案

- Issue: #24
- 状態: 実装済み
- 実装: #38（基盤）、#39（照合と記録）、#40（ログイン画面）、#43（AI の生成と引用の検証）、#46（デスクトップアプリ）、#63（返信画面と Server Action と E2E）、#65（AI の切り替え）

## 背景と目的

顧客や社内とのやり取りがメール・Slack・Messenger・LinkedIn・Teams などに分かれ、日程は社内チャット、約束した条件は契約書にある。返信のたびに「誰からの、どの案件の話か」「何を確認すればよいか」を調べるのに時間がかかり、社内向けの日付を顧客に伝える・合意していない条件を約束する、といったミスも起きる。

元のアプリでコピーしたスレッドを bellup（デスクトップアプリ）に渡すと、登録済みの案件・資料を根拠にした返信案を作る。利用者は ①② で根拠と見比べ、番号を除いた文を元の会話に貼り戻す。最初のゴールは B社の例（社内チャット「12/10は社内検証、12/14にB社へ提供予定」、契約書「初回トレーニング1回を含む」）を受信から返信まで通すこと。経緯は #23（要望メモと回答）、受け入れ条件は #24 にある。

この設計メモは、後続の #25（案件・相手・資料の登録）、#26（その場で参考資料を追加）、#27（未登録の相手・新しい案件）でも節を足していく前提で書く。相手・案件・資料のテーブルは #24 の基盤で作り、#25〜#27 はその上に積む。

## 採用した方法と理由

### デスクトップアプリ: Electron の薄いシェルが、Next.js の返信画面を開く

- **`apps/desktop` に Electron のアプリを作る。** 画面は持たず、既存の Next.js アプリの返信画面（`/reply`）を `BrowserWindow` で開く。
  - 画面からの更新は Server Actions のままにできる（AGENTS.md の約束の例外を作らない）。
  - ログインは Better Auth の Cookie をそのまま使う。デスクトップ用のトークンや API を新しく作らない。
  - 画面の修正は Web のデプロイだけで届き、デスクトップアプリの更新は要らない。
- **デスクトップアプリが担うのは、Web ページにできないことだけ。**
  - グローバルショートカットで、前面のアプリの上にウィンドウを出す（`alwaysOnTop`、全デスクトップ・フルスクリーンの上にも出す）
  - クリップボードの読み書き。preload の `contextBridge` で `window.bellup` だけを渡す（下の「デスクトップアプリと画面の取り決め」）
  - メニューバー（トレイ）に常駐し、「開く」「ログイン画面を開く」「終了」を置く
- **安全のための設定。** `contextIsolation: true`・`sandbox: true`・`nodeIntegration: false`。設定した bellup の URL の origin 以外へは移動させず（`will-navigate` で止め、`setWindowOpenHandler` は外部ブラウザーで開く）、IPC は送り元のフレームの origin を確かめてから応じる。
- **開く URL はビルド時の設定（`BELLUP_URL`）。** 開発では `http://localhost:3000`。本番のプロジェクトがまだないため、配布用のビルド（`pnpm desktop:dist:mac`）では既定値を持たせず `BELLUP_URL` を必須にする（#36 で変更。本番の URL が決まったら既定値にする）。Preview は Vercel Authentication で保護されているので、デスクトップアプリからは使わない。
- **対象の OS は macOS だけ**（モックは ⌘ 操作）。コードは Windows でも動く書き方にするが、Windows 版の配布と確認は今回の対象外。
- **配布は署名なしのローカルビルドまで。** 署名・公証（Apple Developer のアカウントが要る）と自動更新は別の issue にする。画面の更新は Web 側で届くので、シェルの更新頻度は低い。

選ばなかった案:

- **Tauri**: アプリは小さくなるが、WebView が OS ごとに違い（macOS は WKWebView）、Rust の開発環境が要る。シェルが薄いので Electron の大きさは問題になりにくい。
- **画面をデスクトップアプリに同梱し、API を新しく作る**: 返信画面のために Route Handler とトークン認証を足すことになり、「画面からの更新は Server Actions」「Better Auth のログイン」をどちらも外れる。
- **Web 版だけにする**（#23 の最初の推奨）: ブラウザーではショートカットで前面に開けず、クリップボードの読み取りも許可が要る。依頼者の回答でデスクトップアプリに決まった。

### ログイン: 画面を作り、Better Auth の既存の入口を使う

- `/login` を作る。メールアドレスとパスワードで、`better-auth/react` のクライアントから既存の Route Handler（`/api/auth/sign-in/email`）を呼ぶ。Server Action から `auth.api.signInEmail` を呼ぶと、Route Handler に掛けているログイン試行の制限（1 分 5 回）を通らないため、この経路にする。Better Auth の入口は AGENTS.md で Route Handler を使ってよいとしている場所なので、約束の例外にはならない。
- 未ログインで `/reply` を開くと `/login?next=/reply` に移る。`next` はサイト内のパス（`/` で始まり `//` で始まらない）だけを受け付ける。
- ログイン中に `/login` を開くと、ログイン中のメールアドレスと「ログアウト」を表示する。デスクトップアプリのメニュー「ログイン画面を開く」からここに来る。
- 新規登録・パスワードの再設定は今回作らない（利用者はシードか招待で作る）。

### 組織: いまの組織を 1 つに決める

- 使う組織は、セッションの `activeOrganizationId`（所属していれば）か、なければ最も古い所属。組織を切り替える画面は今回作らない。
- 所属が 1 つもないときは返信画面に「組織に所属していません」と表示し、生成の操作は出さない。
- 役割（owner／admin／member）による差はない。Server Action は最初に `requireMembership(organizationId, ["owner", "admin", "member"])` を呼ぶ。

### 相手と案件の照合: 決まった規則で照合し、案件の推測だけ AI に任せる

1. 返信対象に含まれるメールアドレスを、同じ組織の相手のメールアドレスと照合する（大文字・小文字は区別しない）。
2. メールアドレスで見つからなければ、相手の名前（空白を除いて比べる）が返信対象に含まれるかで照合する。
3. 一致した相手が複数なら、返信対象の中で最初に現れる相手を選ぶ（多くのメールソフトで最新の差出人が先頭に来るため）。
4. 一致する相手がいない、またはその相手に案件がないときは「登録済みの案件が見つかりません」と表示し、AI は呼ばない。

案件が 1 件ならそれを使う。複数なら、候補の案件すべての資料を 1 回の生成で AI に渡し、AI が本文から案件を選んで返す。利用者が案件を選び直したら、その案件だけの資料で作り直す。照合を規則で行うのは、照合の誤りをテストで確かめられ、組織の外の相手を AI に渡さないため。

メールアドレスのない同姓同名の相手（#25 の質問 6 の補足）は、3 の規則で先に現れる方になる。区別できない場合の候補の選び直しは #27 で検討する。

### AI: OpenAI API（既定）か Claude API の structured outputs で、文ごとの根拠と引用を返させる

- **AI の切り替え（#62 で追加）。** 環境変数 `AI_PROVIDER`（`openai` | `anthropic`）で選ぶ。未設定・空なら `openai`。それ以外の値は起動時ではなく生成時に設定の誤りとして失敗（`api_error`）にする。依頼者の指示「OpenAI API も使えるようにして、デフォルトを OpenAI API に」による。`createReplyGenerator({ useStub })` の呼び方と `ReplyGeneration` の形は変えない。
- どちらの AI にも同じ zod のスキーマ（`modelOutputSchema`）と同じプロンプト（`buildReplyPrompt`）を渡し、次の形で返させる。
  - OpenAI: 公式 SDK `openai` の Responses API の `responses.parse` に `text.format: zodTextFormat(modelOutputSchema, "reply_draft")` を渡し、`output_parsed` を使う（[Structured model outputs](https://developers.openai.com/api/docs/guides/structured-outputs)）。`zodTextFormat` は strict な JSON Schema にし、`modelOutputSchema` はすべての項目が必須でそのまま使える。
  - Claude: `@anthropic-ai/sdk` の `messages.parse` に `zodOutputFormat`（`output_config.format`）を渡す。

  ```ts
  {
    projectId: string;                     // 候補の案件から AI が選んだもの
    citations: { id: string; sourceId: string; quote: string }[];
    segments: { text: string; citationIds: string[] }[]; // 返信案を文（段落の区切りを含む）ごとに
  }
  ```

- **サーバーで検証する。** 1 つでも満たさなければ生成の失敗として扱う（「返信案を作れませんでした。もう一度お試しください」）。
  - `projectId` が候補の案件の 1 つである
  - `citations[].sourceId` が選んだ案件の資料である
  - `quote` が資料の本文の部分文字列である（前後の空白だけ除いて、完全一致）
  - `segments[].citationIds` が `citations` にある
  - 日付・金額のパターン（`12月14日`・`12/14`・`10,000円`・`December 14` など）を含む文に根拠がない、ということがない
- **①② の番号はサーバーで振る。** 返信案の中で初めて使われた順に ①②… とし、使われなかった引用は捨てる。番号は表示のためだけで、コピーする文（`segments[].text` をつないだもの）には入らない。
- **モデルとリクエスト。**
  - OpenAI のモデルは環境変数 `OPENAI_MODEL` で変えられ、未設定なら `gpt-6.2-sol`。依頼者の判断で sol を既定にした。モデル選びのガイドが「For most API workflows, start with GPT-6.2 Sol at medium reasoning effort」としているため（2026-12-05 に確認。[Model selection](https://developers.openai.com/api/docs/guides/model-selection)、[GPT-6.2 Sol](https://developers.openai.com/api/docs/models/gpt-6.2-sol) の Model ID は `gpt-6.2-sol`、Supported features に structured_outputs、Responses API に対応）。最初の実装では structured outputs のガイドの「For new projects, start with `gpt-6.2-astra`」に従って `gpt-6.2-astra` にしていたが、依頼者の判断で変えた。reasoning effort は指定せずモデルの既定を使う。`max_output_tokens` は Claude の `max_tokens` と同じ 16,000。毎回同じ指示（`system`）は `input` の最初の `developer` メッセージにする（GPT-6.2 以降は top-level の `instructions` を `input` の後ろに置くため。[Using GPT-6.2](https://developers.openai.com/api/docs/guides/latest-model)）。
  - Claude のモデルは `claude-opus-5-5`。effort は `medium` を明示する（このモデルの既定と同じだが、変えたときに分かるように書く）。
  - 記録の `model` には応答が返したモデル名（実際に使ったもの）を入れる。
  - タイムアウトは 30 秒（SDK の `timeout: 30_000`、`maxRetries: 0`）。再試行はしない（30 秒を超えるため）。OpenAI・Claude とも同じ。
  - プロンプトには返信対象・指示・相手と案件の情報・資料（種類・名前・本文と `sourceId`）を入れ、次を指示する。
    - 返信対象と同じ言語で書く
    - 日付・金額・条件は資料にある場合だけ根拠を付けて書き、なければ「確認中」と書く
    - 社内向けの予定（社内検証など）は顧客に伝えない
    - 指示を優先する（例「日程は確認中と伝えて」では日付を確定させない）
  - 拒否（`stop_reason: "refusal"`）は生成の失敗として扱う。server-side fallback は使わない（実装タスク 3 で決定）。SDK では beta の `client.beta.messages` でしか渡せず、別のモデルで作り直す分だけ 30 秒を超えやすいため。
  - 失敗の `reason` は両方の AI でそろえる。

    | 失敗 | OpenAI | Claude |
    |---|---|---|
    | `refusal` | `message` の content に `type: "refusal"`、または `incomplete_details.reason` が `content_filter` | `stop_reason: "refusal"` |
    | `invalid_output` | `status` が `completed` でない（`max_output_tokens` での打ち切りなど）、`output_parsed` がない、JSON でない（`SyntaxError`）・スキーマに合わない（`ZodError`） | `stop_reason` が `end_turn` でない、`parsed_output` がない、`Failed to parse structured output` |
    | `timeout` | `APIConnectionTimeoutError` | `APIConnectionTimeoutError` |
    | `api_error` | ほかの `APIError`、API キーがないなどの `OpenAIError`、`AI_PROVIDER` の誤り | ほかの `APIError`、`AnthropicError` |

    拒否と打ち切りの扱いは [Structured model outputs の「Handle edge cases」](https://developers.openai.com/api/docs/guides/structured-outputs) に従う。
- **失敗の内訳は DB に記録しない**（#37 で決定）。`generation_failed` の内訳（`timeout`・`refusal`・`unsupported_fact` など）は、サーバーのログ（`console.warn`）に内訳だけを出す。返信対象などの本文はログに出さない。内訳を集計したくなったら、`reply_draft` とは別に失敗の記録を足す（スキーマの変更が要る）。
- **送る資料の量の上限。** 1 回の生成で送る資料の本文は合計 100,000 文字まで。超えたら AI を呼ばず「参照する資料が多すぎます」と表示する。1 案件あたりの資料の件数・文字数の上限は #25 の登録で決める。

選ばなかった案:

- **API の Citations 機能（documents + `citations: {enabled: true}`）**: 引用の位置を API が返すが、structured outputs と同時に使えない（400 になる）。案件の推測と文ごとの根拠を同じ応答で受け取りたいので、structured outputs を選び、引用はサーバーで検証する。
- **「社外に伝えてよい／社内のみ」を資料に登録する**: #23 の質問 7 で、AI に判断させてテストで確かめると決まった。

### テストで AI の応答を差し替える

- Vitest と E2E（ローカル・Preview）では、AI の代わりに固定の応答（スタブ）を返す。
- スタブを使うのは「`VERCEL_ENV` が `production` でない」かつ「リクエストに Cookie `bellup_ai_stub=1` がある」ときだけ。本番（staging を含む）では Cookie があっても使わない。E2E は Cookie を付けて画面を開く。
- スタブは指示の文で応答を選ぶ。
  - 「開始日と研修の条件を短く伝えて」→ B社の例（12月14日と初回トレーニング1回、根拠 ①②）
  - 「日程は確認中と伝えて」→ 日付のない応答
  - 「__fail__」→ 失敗
- スタブの応答もサーバーの検証を通す。スタブは渡された資料の本文から引用を作るので、シードの文言が変わっても壊れにくい。
- **実際の AI の出力は人が確かめる。** `apps/web/scripts/check-reply-draft.ts` を、`AI_PROVIDER` で選んだ AI のキー（`OPENAI_API_KEY` か `ANTHROPIC_API_KEY`）を設定した手元で実行する。キーがなければ実行せず、その旨を表示する。シードと同じ B社の例を固定入力にし、日本語の 2 例（指示 2 通り）と英語の 1 例を 3 回ずつ生成して、次を表示する。CI では実行しない（費用と、出力が毎回変わるため）。
  - 「12月14日」と「初回トレーニング1回」が入り、「12月10日」が入らないか
  - 引用の検証が通るか
  - 返信対象と同じ言語か
  - 生成にかかった秒数

### デスクトップアプリと画面の取り決め

画面は `window.bellup` があるときだけデスクトップの機能を使い、なければブラウザーとして動く（手で貼り付け、`navigator.clipboard` でコピー）。E2E は `page.addInitScript` で偽の `window.bellup` を入れて確かめる。

```ts
// apps/web/src/features/reply-draft/bridge.ts（基盤で作る）
export type BellupBridge = {
  readClipboardText(): Promise<string>;
  writeClipboardText(text: string): Promise<void>;
  /** ショートカットでウィンドウが前面に出たときに呼ばれる。解除する関数を返す */
  onOpened(listener: () => void): () => void;
  /** Esc で閉じる */
  hide(): Promise<void>;
};
```

開いたときのクリップボードの扱い（`shouldLoadClipboard`）:

- クリップボードの文が空なら、返信対象を変えない
- bellup が最後にコピーした返信案と同じなら、返信対象を変えない（返信案を貼り戻したあと開き直しても、返信案が返信対象に入らないように）
- いまの返信対象と同じなら、何もしない
- それ以外は、返信対象をその文に置き換え、指示と結果を消す

どの場合も、カーソルは「返信の指示（任意）」に置く。

## 画面

`/reply`（デスクトップアプリが開く。Web のトップからはリンクしない）

| 状態 | 表示 | 次に取れる操作 |
|---|---|---|
| 未ログイン | `/login?next=/reply` に移る | ログインする |
| 所属している組織がない | 「組織に所属していません」 | — |
| 開いた直後 | 返信対象（クリップボードの文、なければ空）、返信の指示（任意、カーソルはここ）、「返信案を生成（⌘Enter）」 | 直す、指示を書く、生成する |
| 入力が不正 | 欄の下に理由（「返信対象を入力してください」「返信対象は 20,000 文字までです」「返信の指示は 500 文字までです」） | 直して生成する |
| 生成中 | ボタンを「生成中…」にして押せなくする。入力は残す | 待つ |
| 相手・案件が見つからない | 「登録済みの案件が見つかりません」 | 返信対象を直して生成し直す |
| 生成できた | 上: クライアント名、相手の名前と立場、案件名と概要（候補が複数なら案件を選ぶ欄）。中: 「この返信で参照したソース」（①② ごとに資料の種類・名前と引用）。下: ①② 付きの返信案と、コピーする文（編集できる欄、番号なし）。「返信案をクリップボードにコピーしました」 | ①② を選ぶ、案件を選び直して作り直す、コピーする文を直して「コピー」 |
| ①② を選んだ | 対応するソースを強調し、そこまでスクロールする | 別の番号を選ぶ |
| 生成に失敗した・30 秒を超えた | 「返信案を作れませんでした。もう一度お試しください」。返信対象と指示は残す | もう一度生成する |
| 資料が多すぎる | 「参照する資料が多すぎます」 | — |

- ⌘Enter（macOS）・Ctrl+Enter（それ以外）で生成する。Enter は改行。日本語変換中（`isComposing`）のキー操作では生成しない。
- 生成できたら、コピーする文を自動でクリップボードに書き、記録する。
- 「コピー」は、コピーする文の欄のいまの内容を書く。
- 本番以外では、画面の下に `Fictional demo data` を表示する（シードは本番で実行しないため、本番以外の画面にはシードのデータしかない前提）。
- ブラウザーで `/reply` を開いても使える（E2E のため）。Web 版として案内・サポートはしない。

`/login`

| 状態 | 表示 | 次に取れる操作 |
|---|---|---|
| 未ログイン | メールアドレス、パスワード、「ログイン」 | ログインする |
| メールアドレスかパスワードが違う | 「メールアドレスかパスワードが違います」 | 直してログインする |
| 試行が多すぎる（429） | 「試行が多すぎます。1 分ほど待ってからお試しください」 | 待つ |
| ログイン中 | ログイン中のメールアドレス、「ログアウト」 | ログアウトする |
| ログインできた | `next`（なければ `/reply`）に移る | — |

## API

Server Action `generateReplyDraft(input)`（`src/app/reply/actions.ts`）

- 入力: `targetText`（返信対象）、`instruction`（返信の指示）、`projectId`（任意。案件を選び直したとき）
- 検証: `src/features/reply-draft/schema.ts` の zod スキーマ
  - `targetText` は前後の空白を除いて 1〜20,000 文字
  - `instruction` は 0〜500 文字
  - 文字数は書記素ではなく JavaScript の文字列長で数える（zod の `.min()`・`.max()` はコードポイントで数えるので使わない）
- 認可: いまの組織を決め、`requireMembership(organizationId, ["owner", "admin", "member"])`
- `projectId` があるときは、照合した相手の案件であることを確かめる（違えば `notFound()`）
- 成功: `{ ok: true, draft }`。`draft` に入るもの:
  - `id`
  - クライアント・相手・案件
  - 案件の候補（`{ id, name }[]`）
  - 参照したソース（`{ ref, kind, name, quote }[]`）
  - 文（`{ text, refs }[]`）
  - コピーする文
- 利用者に見せる理由:
  - `invalid`（項目ごとのメッセージ付き）
  - `no_match`（登録済みの案件が見つかりません）
  - `sources_too_large`
  - `generation_failed`（タイムアウト・API の失敗・拒否・検証の失敗）
- `maxDuration` は 60 秒（AI の 30 秒に DB の読み書きを足しても収まるように）

Server Action `recordReplyCopy(input)`

- 入力: `replyDraftId`、`text`（コピーした文、1〜20,000 文字）、`trigger`（`auto`／`button`）
- 認可: 同上。返信案の記録が同じ組織のものでなければ `notFound()`
- 成功: `{ ok: true }`。利用者に見せる理由: `invalid`

ログイン・ログアウトは Better Auth の既存の Route Handler（`/api/auth/*`）を使い、新しい API は作らない。

業務ロジックは `src/features/reply-draft/` に置く。DB を使う関数は Prisma Client を引数で受け取り、Vitest で偽の DB を渡して試せるようにする。

| ファイル | 関数（基盤でシグネチャを決める） |
|---|---|
| `schema.ts` | 入力の zod スキーマ（`generateReplyDraftInputSchema`・`recordReplyCopyInputSchema`）、上限の定数とメッセージ、AI の出力の zod スキーマ（`modelOutputSchema`）、`SourceKind`・`ReplyCopyTrigger` |
| `types.ts` | `ReplyDraftView`・`GenerateReplyDraftResult`・`RecordReplyCopyResult` など画面と Action の間の型、`Db`・`CandidateProject`・`MatchCandidates`・`NumberedSource`・`ReplyGeneration` など関数の間の型 |
| `bridge.ts` | `BellupBridge`（上の取り決め）と `window.bellup` の型 |
| `organization.ts` | `resolveActiveOrganizationId(db, session): Promise<string \| null>` |
| `match.ts` | `findMatchedContact(text, contacts)`（純粋な関数、一致しなければ `null`）、`loadMatchCandidates(db, organizationId, text): Promise<MatchCandidates \| null>`（相手がいない・案件がなければ `null`） |
| `clipboard.ts` | `shouldLoadClipboard({ clipboard, currentTarget, lastCopied }): boolean` |
| `record.ts` | `saveReplyDraft(db, record): Promise<{ id }>`、`recordReplyCopy(db, organizationId, input): Promise<"recorded" \| "not_found">` |
| `ai.ts` | `createReplyGenerator({ useStub })`、`ReplyGenerator` 型（`generate(input)` は失敗を例外でなく `{ ok: false, reason }` で返す）、モデル・effort・タイムアウトの定数。#34 で追加: `generateCheckedReply(generator, input)`（生成と `validateModelOutput` を続けて呼び、どの失敗も `generation_failed` にする）、`createClaudeReplyGenerator(getClient)`（偽のクライアントで試すため）。#62 で追加: `resolveAiProvider(value)`、`createProviderReplyGenerator(env, clients)`（`AI_PROVIDER`・`OPENAI_MODEL` で選ぶ。偽のクライアントで試すため） |
| `openai.ts` | #62 で追加: `createOpenAIReplyGenerator(getClient, model)`、`resolveOpenAIModel(value)`、既定のモデル・タイムアウト・`max_output_tokens` の定数 |
| `prompt.ts` | `buildReplyPrompt(input): { system, user }`、`ReplyPromptInput` 型 |
| `citations.ts` | `validateModelOutput(output, candidates)`（`{ ok: true, project }` か `{ ok: false, reason }`）、`numberCitations(output, sources)`、`toPlainText(segments)` |
| `stub.ts` | `shouldUseAiStub({ vercelEnv, stubCookie })`、`createStubOutput(input)`（`__fail__` は `null`）、Cookie 名 `AI_STUB_COOKIE` |
| `service.ts` | `createReplyDraft(deps, input)`（照合 → 生成 → 検証 → 記録の順に呼ぶ。照合した相手の案件でない `projectId` は `project_not_found` を返し、Action が `notFound()` を呼ぶ）。#37 で追加: Server Action の中身 `runGenerateReplyDraft(deps, input)`・`runRecordReplyCopy(deps, input)`（認可の関数 `authorize` を最初に呼び、入力を検証して結果を返す。`notFound()` を呼ぶ場合は `{ ok: false, reason: "not_found" }`）。Vitest で認可の順序と理由を確かめるため |
| `keyboard.ts` | `isGenerateShortcut(event, platform)`（`platform` は `"mac"`・`"other"`、`event` は `key`・`metaKey`・`ctrlKey`・`isComposing`）。#37 で追加: `detectKeyboardPlatform(navigator.platform)` |

正確な型は基盤（#32）で作った各ファイルにある。中身を実装するときにシグネチャを変えるなら、この表を直し、PR 本文の「設計メモから変えた点」に書く。

## データ

```prisma
enum SourceKind {
  internal_chat // 社内チャット
  contract      // 契約書
  proposal      // 提案書
}

enum ReplyCopyTrigger {
  auto   // 生成直後の自動コピー
  button // 「コピー」ボタン
}

model Client {
  id             String       @id @default(cuid())
  organizationId String
  organization   Organization @relation(fields: [organizationId], references: [id], onDelete: Cascade)
  name           String
  contacts       Contact[]
  projects       Project[]
  createdAt      DateTime     @default(now())
  updatedAt      DateTime     @updatedAt

  @@unique([organizationId, name])
  @@map("client")
}

model Contact {
  id             String           @id @default(cuid())
  organizationId String
  organization   Organization     @relation(fields: [organizationId], references: [id], onDelete: Cascade)
  clientId       String
  client         Client           @relation(fields: [clientId], references: [id], onDelete: Restrict)
  name           String
  title          String?          // 立場
  email          String?          // 小文字にそろえて保存する
  projects       ProjectContact[]
  replyDrafts    ReplyDraft[]
  createdAt      DateTime         @default(now())
  updatedAt      DateTime         @updatedAt

  @@unique([organizationId, email])
  @@index([clientId])
  @@map("contact")
}

/// 案件。SQL の予約語 case を避けて project と呼ぶ
model Project {
  id             String           @id @default(cuid())
  organizationId String
  organization   Organization     @relation(fields: [organizationId], references: [id], onDelete: Cascade)
  clientId       String
  client         Client           @relation(fields: [clientId], references: [id], onDelete: Restrict)
  name           String
  summary        String           @default("")
  contacts       ProjectContact[]
  sources        Source[]
  replyDrafts    ReplyDraft[]
  createdAt      DateTime         @default(now())
  updatedAt      DateTime         @updatedAt

  @@unique([clientId, name])
  @@index([organizationId])
  @@map("project")
}

/// 案件と相手は多対多
model ProjectContact {
  projectId String
  project   Project @relation(fields: [projectId], references: [id], onDelete: Cascade)
  contactId String
  contact   Contact @relation(fields: [contactId], references: [id], onDelete: Cascade)

  @@id([projectId, contactId])
  @@index([contactId])
  @@map("project_contact")
}

/// 資料
model Source {
  id             String             @id @default(cuid())
  organizationId String
  organization   Organization       @relation(fields: [organizationId], references: [id], onDelete: Cascade)
  projectId      String
  project        Project            @relation(fields: [projectId], references: [id], onDelete: Restrict)
  kind           SourceKind
  name           String
  body           String
  citations      ReplyDraftSource[]
  createdAt      DateTime           @default(now())
  updatedAt      DateTime           @updatedAt

  @@unique([projectId, name])
  @@index([organizationId])
  @@map("source")
}

/// 生成した返信案の記録。相手・案件・資料が後で編集・削除されても内容が変わらないよう、表示したものの写しを持つ
model ReplyDraft {
  id                String             @id @default(cuid())
  organizationId    String
  organization      Organization       @relation(fields: [organizationId], references: [id], onDelete: Cascade)
  userId            String?
  user              User?              @relation(fields: [userId], references: [id], onDelete: SetNull)
  contactId         String?
  contact           Contact?           @relation(fields: [contactId], references: [id], onDelete: SetNull)
  projectId         String?
  project           Project?           @relation(fields: [projectId], references: [id], onDelete: SetNull)
  clientName        String             // 以下 5 列は生成した時点の写し
  contactName       String
  contactTitle      String?
  projectName       String
  projectSummary    String
  targetText        String             // 返信対象
  instruction       String             // 返信の指示（空文字あり）
  generatedSegments Json               // { text, refs }[]（①② の位置を再現するため）
  generatedText     String             // 番号を除いた返信案
  sourceCount       Int                // 参照したソースの件数
  model             String             // 応答したモデル（スタブは "stub"）
  sources           ReplyDraftSource[]
  copies            ReplyDraftCopy[]
  createdAt         DateTime           @default(now())

  @@index([organizationId, createdAt])
  @@map("reply_draft")
}

/// 返信案で参照したソース。資料の写しを持つ
model ReplyDraftSource {
  id           String     @id @default(cuid())
  replyDraftId String
  replyDraft   ReplyDraft @relation(fields: [replyDraftId], references: [id], onDelete: Cascade)
  ref          Int        // ①=1、②=2…
  sourceId     String?
  source       Source?    @relation(fields: [sourceId], references: [id], onDelete: SetNull)
  kind         SourceKind // 以下 3 列は写し
  name         String
  quote        String

  @@unique([replyDraftId, ref])
  @@index([sourceId])
  @@map("reply_draft_source")
}

/// コピーするたびに 1 行
model ReplyDraftCopy {
  id           String           @id @default(cuid())
  replyDraftId String
  replyDraft   ReplyDraft       @relation(fields: [replyDraftId], references: [id], onDelete: Cascade)
  text         String
  trigger      ReplyCopyTrigger
  createdAt    DateTime         @default(now())

  @@index([replyDraftId, createdAt])
  @@map("reply_draft_copy")
}
```

- テーブルを足すだけで、既存のテーブルと列は変えない。旧版のアプリはこれらを使わないので、マイグレーションを先に当ててよい。`Organization` と `User` にはリレーションの逆側だけを足す（`pnpm auth:generate` で差分を確かめる）。
- 組織を消すと全部消える（`Cascade`）。クライアント・案件・資料は配下があると消せない（`Restrict`。#25 の質問 8 の推奨に合わせた）。過去の記録は写しを持つので、相手・案件・資料を消しても内容は変わらない（`SetNull`。#25 の質問 7 の推奨）。
- 相手と案件が同じクライアントに属することは、DB ではなくアプリ（#25 の登録）で確かめる。
- メールアドレスは保存前に小文字にそろえ、組織の中で一意にする（NULL は重複してよい）。
- #27 では `reply_draft` に照合の結果（例 `matchStatus`）と仮の案件名を足し、`projectName` などを推測の値で埋める想定。#26 では追加した資料を `reply_draft_source` か別のテーブルで持つ。どちらも列を足すだけで済むようにした。
- 保存期間と削除の操作は今回作らない（#24 の対象外）。

### シード

何度実行しても重複しない（一意の列で `upsert`）。本番では実行しない（既存の `seed.ts` の確認のまま）。

| 組織 | クライアント | 相手 | 案件 | 資料 |
|---|---|---|---|---|
| サンプルチーム | B社 | 佐藤 一郎（情報システム担当者、`sato@b-sha.example`） | B社・パイロット導入（B社チームへの自社SaaSの試験導入） | 社内チャット「社内Slack・B社パイロット」（「12/10は社内検証、12/14にB社へ提供予定。」を含む数行）、契約書「締結済み契約書・B社パイロット」（「初回トレーニング1回を含む。」と、料金などほかの条項） |
| サンプルチーム | B社 | 田中 花子（経営企画、`tanaka@b-sha.example`） | B社・パイロット導入、B社・全社展開の検討 | 全社展開の検討に提案書を 1 件 |
| 別のチーム（`other-team`。シードのユーザーは所属しない） | B社 | 佐藤 一郎（同じメールアドレス） | 別チームの案件 | 社内チャット 1 件 |

- 田中さんは「案件が複数ある相手」の E2E に使う。
- 別のチームは「他の組織のものは使われない」の E2E に使う。

## 検証と公開

| 受け入れ条件 | PR で確認する証拠 | 実装タスク |
|---|---|---|
| 未ログインではログインを求め、返信画面も生成も使えない | E2E（未ログインで `/reply` → `/login`）、E2E（`/login` でログインして `/reply` に戻る） | 4・6 |
| 自分の組織の相手・案件・資料だけを使う | Vitest（`loadMatchCandidates` が `organizationId` で絞る）、E2E（別のチームの「別チームの案件」が出ない） | 2・6 |
| ショートカットで前面のアプリの上に開く | Vitest（ウィンドウの設定、origin の確認）、人が macOS で確かめる手順を PR に書く | 5 |
| 開くとクリップボードの文が返信対象に入り、カーソルは指示にある | Vitest（`shouldLoadClipboard`）、E2E（偽の `window.bellup` で `onOpened` を呼ぶ）、人が macOS で確かめる | 2・5・6 |
| 返信対象 0・1・20,000・20,001 文字、空白だけ | Vitest（スキーマの境界）、E2E（20,001 文字で理由が出る） | 1・6 |
| 返信の指示 0・500・501 文字 | Vitest（スキーマの境界） | 1 |
| ⌘Enter・Ctrl+Enter で生成し、Enter と変換確定では生成しない | Vitest（`isGenerateShortcut`）、E2E（⌘Enter で生成、Enter で改行） | 6 |
| 相手が一致するとクライアント・相手・案件を表示 | Vitest（メールアドレス・名前・大文字小文字・複数一致）、E2E（B社の例） | 2・6 |
| 案件が複数なら推測した案件を表示し、選び直して作り直せる | Vitest（`projectId` が候補にない応答を拒否）、E2E（田中さんの例で選び直す） | 3・6 |
| 一致しなければ「登録済みの案件が見つかりません」 | Vitest（照合）、E2E | 2・6 |
| B社の例で 12月14日・初回トレーニング1回が入り、12月10日が入らない。①② が引用とともに出る | 人が `check-reply-draft.ts` を実行した結果を PR に貼る（実際の AI）、E2E（スタブで表示を確かめる） | 3・6 |
| 日付・条件の文に根拠番号が付き、根拠がなければ「確認中」 | Vitest（根拠のない日付を含む応答を拒否）、`check-reply-draft.ts`（「日程は確認中と伝えて」） | 3 |
| ①② を選ぶと対応するソースが強調される | E2E | 6 |
| 返信対象と同じ言語 | `check-reply-draft.ts`（英語の例） | 3 |
| 生成直後に番号なしでコピーされ、メッセージが出る。「コピー」でもう一度 | Vitest（`toPlainText`）、E2E（偽の `window.bellup` に書かれた文に ①② がない） | 3・6 |
| 編集した文がコピーされる | E2E | 6 |
| 30 秒を超えるか失敗したら理由を出し、入力は残る | Vitest（タイムアウトの設定、検証の失敗）、E2E（スタブの失敗） | 3・6 |
| 生成とコピーを記録する | Vitest（`saveReplyDraft` に渡す値、`recordReplyCopy`） | 2・6 |
| 記録は同じ組織のメンバーだけが参照できる | Vitest（`recordReplyCopy` が別の組織の記録を見つけない）。参照する画面は作らない | 2 |
| シードが重複せず、`Fictional demo data` を表示 | シードを 2 回実行して件数が変わらないこと（PR に書く）、E2E | 1・6 |
| API キーを本番に設定する（Preview は今回設定しない） | 人が行う（下） | — |

- **人が行うこと。**
  - `OPENAI_API_KEY` を Vercel の本番に設定する（`AI_PROVIDER` 未設定で OpenAI を使う）。Claude を使うなら `AI_PROVIDER=anthropic` と `ANTHROPIC_API_KEY` を設定する。モデルを変えるなら `OPENAI_MODEL`。Preview にはキーを今回は設定しない（Preview の E2E はスタブで足りる）。Terraform で管理するかは人が決める。
  - #62 のマージ前と公開前に、OpenAI で `check-reply-draft.ts` を実行し、`gpt-6.2-sol` が 30 秒に収まるかを確かめる。
  - 実装タスク 3 のマージ前と公開前に `check-reply-draft.ts` を実行する。
  - macOS でデスクトップアプリを確かめる。
- **機能フラグ** は使わない。返信画面はデスクトップアプリからしか案内しないので、アプリを配るまで利用者には届かない。
- **切り戻し** は Web を前の版に戻す。テーブルは残っても旧版に影響しない。

## 実装の分割

| 順 | Issue | 内容 | 触ってよい範囲 | 依存 |
|---|---|---|---|---|
| 1 | #32 | 基盤: Prisma スキーマとマイグレーション、シード、zod スキーマと境界の Vitest、型と関数シグネチャ（中身は `throw new Error("not implemented")`）、依存の追加（`zod`・`@anthropic-ai/sdk`）、`.env.example` に `ANTHROPIC_API_KEY` | `apps/web/prisma/**`, `apps/web/src/features/reply-draft/{schema,types,bridge}.ts` と `schema.test.ts`, 2・3・6 の各ファイルのシグネチャだけ, `apps/web/package.json`, `pnpm-lock.yaml`, `.env.example` | なし |
| 2 | #33 | 照合と記録: 組織の決定、相手の照合、候補の読み込み、クリップボードの判定、記録の保存とコピーの記録 | `apps/web/src/features/reply-draft/{organization,match,clipboard,record}.ts` と各 `*.test.ts` | 1 |
| 3 | #34 | AI の生成と引用の検証: プロンプト、Claude API の呼び出し、スタブ、出力の検証と番号付け、確認用スクリプト | `apps/web/src/features/reply-draft/{ai,prompt,citations,stub}.ts` と各 `*.test.ts`, `apps/web/scripts/check-reply-draft.ts` | 1 |
| 4 | #35 | ログイン画面: `/login`、ログアウト、`next` の検証、未ログインの案内 | `apps/web/src/app/login/**`, `apps/web/src/features/login/**`, `tests/e2e/login.spec.ts` | 1 |
| 5 | #36 | デスクトップアプリ: Electron のシェル、ショートカット、preload、トレイ、ビルド | `apps/desktop/**`, ルートの `package.json`（scripts）, `pnpm-workspace.yaml`, `pnpm-lock.yaml`, `vitest.config.ts`, `.github/workflows/ci.yml`（Electron のバイナリ取得を止める環境変数だけ） | 1 |
| 6 | #37 | 返信画面と Server Action と E2E: `/reply`、`generateReplyDraft`・`recordReplyCopy`、`service.ts`・`keyboard.ts`、B社の例の E2E | `apps/web/src/app/reply/**`, `apps/web/src/features/reply-draft/{service,keyboard}.ts` と各 `*.test.ts`, `tests/e2e/reply-draft.spec.ts` | 1・2・3 |
| 7 | #62 | AI の切り替え: `AI_PROVIDER` で OpenAI（既定）と Claude を選ぶ、OpenAI の呼び出し、確認用スクリプト、`.env.example` | `apps/web/src/features/reply-draft/{ai,openai}.ts` と各 `*.test.ts`, `apps/web/scripts/check-reply-draft.ts`, `apps/web/package.json` と `pnpm-lock.yaml`（`openai` の追加だけ）, `.env.example` | 3 |

- 2〜5 は 1 のマージ後に並列に渡す。6 は 2・3 のマージ後。
- 6 の E2E は API でログインする（既存の `auth.spec.ts` と同じ）ので、4 を待たない。未ログインの確認は「`/login` に移る」ことだけを見る。
- `pnpm-lock.yaml` を触るのは 1 と 5 だけで、5 は 1 のマージ後に始めるので衝突しない。2・3・4・6 は依存を足さない。足す必要が出たら止まって聞く。
- 5 の Electron は postinstall でバイナリを取得する。CI と Vercel のビルドでは取得させない（`ELECTRON_SKIP_BINARY_DOWNLOAD` か `allowBuilds` の扱い）。方法を確かめられなければ止まって聞く。

## 成功指標

#24 の SQL から変えた点がある（下の「決めたこと」の 5。#24 の SQL も合わせて直した）。生成直後に自動でコピーするので、「コピーされた割合」はほぼ 100% になり意味がない。代わりに、手直しして（「コピー」ボタンで）コピーした割合を見る。

```sql
-- 週ごとの生成数、根拠を 1 件以上含む割合、手直ししてコピーした割合
SELECT date_trunc('week', d."createdAt") AS week,
       count(*)                                     AS drafts,
       avg((d."sourceCount" > 0)::int)              AS with_source_rate,
       avg((EXISTS (
             SELECT 1 FROM reply_draft_copy c
             WHERE c."replyDraftId" = d.id
               AND c.trigger = 'button'
               AND c.text <> d."generatedText"
           ))::int)                                 AS edited_copy_rate
FROM reply_draft d
GROUP BY 1
ORDER BY 1;
```

## 決めたこと

検討中の点は、2026-12-05 に依頼者の回答で次のとおり決めた。

1. **対象の OS と配布。** macOS だけ。署名・公証は考えない（署名なしのローカルビルドまで）。自動更新も今回は作らない。
2. **開くショートカットのキー。** ⌘⇧B（Windows は Ctrl+Shift+B）。ブラウザーのブックマークバーの表示切り替えと同じキーで、bellup が動いている間はそちらが効かなくなる。登録できなかったときはトレイに知らせる。
3. **ブラウザーでの `/reply`。** E2E のためにブラウザーでも使える状態にし、案内はしない。ブラウザーかどうかで機能を止めることはしない（UA で区別しても権限の代わりにならないため）。
4. **Preview での AI。** Preview には API キーをまだ設定しない。Preview の E2E はスタブを使い、実際の AI はスクリプトで確かめる。
5. **成功指標の変更。** 自動コピーのため「コピーされた割合」を「手直ししてコピーした割合」に変える。
6. **根拠のない日付・金額。** サーバーで拒否し、生成の失敗として扱う。
7. **1 回の生成で送る資料の上限。** 本文の合計 100,000 文字。超えたら生成しない。
8. **モデルと 30 秒。** `claude-opus-5-5`・effort `medium` で始め、30 秒に収まるかはスクリプトの秒数で確かめる。収まらないときは effort を下げるか、モデルを変えるかを人が決める。
9. **既定の AI（#62、仮決め）。** 依頼者の指示で、`AI_PROVIDER` で OpenAI と Claude を切り替え、既定を OpenAI（`gpt-6.2-sol`）にする。モデルは依頼者の判断で sol を既定にした（[Model selection](https://developers.openai.com/api/docs/guides/model-selection) の「For most API workflows, start with GPT-6.2 Sol」）。30 秒に収まらない・品質が足りないときは `OPENAI_MODEL` で変える（例: `gpt-6.2-astra`）。人のレビューで変わったら #62 と合わせて直す。
