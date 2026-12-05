# 英語のデモのための隠し導線（`?lang=en`）と英語のデモ用データ

- Issue: #96
- 状態: 実装中（#100 の基盤、#101 の AI、#102 のシードを実装済み。#103〜#106 は未実装）
- 実装: #116（#100 基盤）、#114（#101 AI の言語とスタブ）、#113（#102 英語のデモ用シード）

## 背景と目的

- デモ動画を英語で作る必要があるが、画面の文言（`apps/web/src/app/reply/messages.ts`・`features/login/messages.ts`・`features/registration/schema.ts` の `REGISTRATION_MESSAGES`・各画面の JSX に直接書いた文）、シードのデータ（B社・佐藤 一郎）、AI の返信案（スタブを含む）がすべて日本語で、英語のデモが撮れない。
- 利用者に英語を公開したいわけではない。通常の画面には切り替えの UI を出さず、URL の `?lang=en` という隠し導線で英語にする。既定は日本語のまま。
- 返信画面（`/reply`）はデスクトップアプリで使うもの（admin-console.md の「決めたこと」17）なので、デモ動画の中心はデスクトップアプリになる。デスクトップアプリでも同じ仕組みで英語にできる必要がある。
- 管理画面（#71 の #78〜#81・#84・#85・#80）や #87 の案内など、これから作られる画面が多い。辞書の仕組みを先に入れ、まだ作られていない画面が最初から辞書を使えるようにする。

## 採用した方法と理由

### 言語の決め方: Cookie `bellup_lang` と、`?lang=` を受ける proxy

```
GET /reply?lang=en ──▶ src/proxy.ts（matcher は ?lang があるときだけ）
                         ├─ lang=en → Set-Cookie: bellup_lang=en; 307 で ?lang を除いた URL へ
                         ├─ lang=ja → Cookie を消す; 307 で ?lang を除いた URL へ
                         └─ それ以外の値・GET/HEAD 以外 → 何もしない（そのまま通す）
GET /reply ──▶ root layout と各ページが getLocale()（cookies() の bellup_lang。なければ ja）
```

- **Cookie**: 名前 `bellup_lang`、値は `en` だけ（日本語は Cookie なし）。`Path=/`・`Max-Age=31536000`（1 年）・`SameSite=Lax`・`HttpOnly`・https では `Secure`。画面の JavaScript は Cookie を読まず、言語は root layout から Provider で渡す。
- **`src/proxy.ts`**（Next.js 16 の Proxy。旧 middleware）: `config.matcher` に `has: [{ type: "query", key: "lang" }]` を付け、`?lang` があるリクエストだけで動かす。`_next/static`・`_next/image`・`api`・`favicon.ico` は除く。`?lang` を除いた URL に 307 で移すので、以後の URL・スクリーンショット・`/login?next=` に `lang` が残らない。
- **読む側**: `src/i18n/server.ts` の `getLocale()`（`cookies()` を読み、`ja`・`en` 以外は `ja`）。root layout が `<html lang>` と `LocaleProvider` に渡す。
- 根拠: `node_modules/next/dist/docs/app/guides/internationalization.md`（Next.js 16.5.0 同梱）は、言語をパス（`app/[lang]/`）で表し Proxy でリダイレクトする方法と、辞書（`getDictionary`）を Server Component で読む方法を示している。辞書の考え方はそのまま使い、言語の置き場所だけをパスから Cookie に変える（理由は「決めたこと」1・2）。`proxy.md` の「Matcher」（`has` の `query` 条件）と「Using Cookies」も参照。

### 辞書: 画面ごとの `defineMessages({ ja, en })`、サーバーとクライアントで同じものを使う

```ts
// apps/web/src/i18n/messages.ts（基盤で作る。シグネチャはこの形）
export const LOCALES = ["ja", "en"] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = "ja";
export const LANG_COOKIE = "bellup_lang";
export function parseLocale(value: string | null | undefined): Locale | null;

/** ja を正とし、en が同じキー・同じ引数の関数を持つことを型で確かめる */
export function defineMessages<const T extends Messages>(messages: { ja: T; en: NoInfer<Widen<T>> }): { ja: T; en: Widen<T> };

// apps/web/src/i18n/server.ts（Server Component 用。'server-only'）
export async function getLocale(): Promise<Locale>;
export async function getMessages<M>(messages: { ja: M; en: M }): Promise<M>;

// apps/web/src/i18n/client.tsx（'use client'）
export function LocaleProvider(props: { locale: Locale; children: ReactNode }): ReactNode;
export function useLocale(): Locale;
export function useMessages<M>(messages: { ja: M; en: M }): M;

// apps/web/src/i18n/format.ts（日時・数の書式。record-stamp.tsx の Intl.DateTimeFormat("ja-JP") などを置き換える）
export function formatDateTime(locale: Locale, date: Date): string;
export function formatNumber(locale: Locale, value: number): string;
```

- 文言は **画面・機能ごとのファイル** に `defineMessages({ ja: {...}, en: {...} })` で書く（例: `app/reply/messages.ts`、`features/login/messages.ts`、`features/registration/messages.ts`、これから作る `app/(console)/admin/members/messages.ts`）。1 つの大きな辞書ファイルにしないので、並行して作る画面どうしが同じファイルを触らない。
- 値は文字列か、差し込む値を受け取る関数（例 `deleteConfirm: (name: string) => ...`）。辞書のモジュールはサーバー専用にしないので、Client Component は `useMessages(replyMessages)` で直接 import する（両言語が JS に入るが、画面ごとに数 KB）。Server Component は `await getMessages(replyMessages)`。
- `en` に欠けたキー・余計なキーがあれば `tsc` で失敗する。
- 新しい画面は最初からこの形で書く（AGENTS.md の「実装の約束」に基盤のタスクで 1 行足す）。

### サーバーから返す理由: キーで返し、画面で辞書を引く

- AGENTS.md の約束どおり、Server Action は利用者に見せる **理由のキー** を返し、文は画面が辞書から作る。返信の `no_match`・`generation_failed` などはすでにキーなので、画面の辞書を引くだけ。
- 登録（`features/registration`）は、いま `fieldErrors` に日本語の文を入れて返している（`REGISTRATION_MESSAGES` と zod の `message`）。これを **キーと差し込む値**（`{ key: "duplicateClientName" }`、`{ key: "projectSourcesTooLong", values: { totalLength } }` など）に変え、画面が `features/registration/messages.ts` で文にする。zod の `message` にもキーを入れ、フォームのクライアント側の検証と同じ表示の経路にする。
- 返信の入力（`features/reply-draft/schema.ts` の `targetTextRequired` など）と追加した資料（`attachments/schema.ts` の `tooMany` など）も同じ形にする。
- ログインは HTTP ステータスから文を選ぶ関数（`signInErrorMessage`）を、キーを返す関数に変える。

### デスクトップアプリ: 起動引数 `--bellup-lang=en` を最初に開く URL の `?lang=` にする

- デスクトップアプリは URL 欄がないので、起動引数 `--bellup-lang=en|ja` を受け取り、最初に開くページ（`/reply` または `/login`）の URL に `?lang=en|ja` を付ける。あとは Web と同じ proxy が Cookie を書く。Cookie は Electron の既定のセッションに保存される（`Max-Age` 付きなので再起動後も残る）ので、2 回目からは引数なしでも英語のまま。`--bellup-lang=ja` で戻す。
- 開発: `pnpm desktop:dev -- --bellup-lang=en`。ビルドしたもの: `open -a bellup --args --bellup-lang=en`。
- `--lang` は Chromium の既存のスイッチ（UI のロケール）と同じ名前なので使わない。

### 英語のデモ用シード: 別組織 `demo-en` と専用のユーザー

- `prisma/seed.ts` に、日本語の B社の例と同じ構成の英語のデータを **別の組織 `demo-en`** に足す。既存の `sample-team`・`other-team` とそのデータには触らない（既存の E2E の照合と件数が変わらない）。
- ユーザーは `demo-en@example.com`（名前 `Demo Owner`、パスワードは既存のシードと同じ `SEED_USER_PASSWORD`）。`demo-en` の owner で、`sample-team` には所属しない。いまの組織は「最も古い所属」で決まる（`resolveActiveOrganizationId`）ので、このユーザーでログインすれば `demo-en` のデータだけが使われる。
- 作り方は #76（PR #94）の `ensureCredentialUser`・`ensureMember` と `seedReplyDraftData`（一意の列で upsert）を使い、何度実行しても重複しない。
- データはすべて架空のもの（下の「データ」の表）。`.example` のドメインだけを使う。

### AI: 返信の言語を返信対象から決め、プロンプトに言語だけを渡す

- `features/reply-draft/language.ts` に `detectReplyLanguage(targetText): "ja" | "en"` を作る（かな・漢字を含めば `ja`、含まなければ `en`。スタブの `JAPANESE_PATTERN` と同じ規則を 1 か所にまとめる）。
- `buildReplyPrompt` が返信対象から言語を決め、user に `<language>en</language>` を足す。system の「返信の書き方 1」を「`<language>` の言語で書く（`ja` は日本語、`en` は英語）」に変える。system はほかは日本語のまま。OpenAI（`openai.ts`）と Claude（`ai.ts`）はどちらも `buildReplyPrompt` を使うので、生成の側は変えない（両方で `<language>` が送られることを Vitest で確かめる）。
- 画面の言語（Cookie）は AI に渡さない。日本語の画面で英語のメールに返信しても、いまと同じく英語の返信案になる。
- `ReplyPromptInput` の形・`service.ts`・Server Action は変えない。
- スタブ（`stub.ts`）は `detectReplyLanguage` が `en` のとき英語の応答を返す（「テストで AI の応答を差し替える」）。

### テストで AI の応答を差し替える（英語）

Cookie `bellup_ai_stub=1` のスタブに、返信対象が英語のときの応答を足す。日本語の応答は変えない。

| 指示 | 英語の応答 |
|---|---|
| `__fail__` | 失敗（いまと同じ） |
| `being confirmed` を含む（例 `Tell them the start date is still being confirmed`） | 日付のない応答: `The start date is still being confirmed. We will let you know once it is fixed.` |
| それ以外（例 `Briefly tell her the start date and the training terms.`） | 提供日と研修の応答（下）。資料に提供日・研修がなければその文を省き、両方なければ `We are checking on your question and will get back to you shortly.` |

提供日と研修の応答（相手が `Emily Carter` のとき）:

```
Dear Emily,

Thank you for your message.

We plan to start the service on December 14.①
The pilot includes one initial training session.②

Best regards,
```

- 宛名は登録済みの相手の名前の最初の語（`Dear Emily,`）。相手が未登録なら差出人の行の名前、なければ宛名を書かない（日本語と同じ規則）。
- ① の引用は社内チャットの `We deliver to Company B on 12/14`（正規表現の例 `/deliver[^.\n]*? on (\d{1,2})\/(\d{1,2})/i`）。`12/10 is our internal QA.` には当たらない。日付は英語の月名（`December 14`）にし、`citations.ts` の英語の日付の検出で根拠が要る文になる。
- ② の引用は契約書の `The Pilot includes one initial training session.`。
- 仮の案件（`createProvisionalStubOutput`）はすでに英語に対応しているので変えない。

## 画面

画面の構成・動きは変えない。文言だけが Cookie で切り替わる。

| 状態 | 表示 | 次に取れる操作 |
|---|---|---|
| Cookie なし、または `?lang=ja` を開いた | いまと同じ日本語。`<html lang="ja">` | — |
| `?lang=en` を開いた | `?lang` を除いた同じページに移り、英語。`<html lang="en">` | ページを移っても英語のまま |
| 英語で、サーバーが理由を返した（例 登録の重複、返信の `generation_failed`、ログインの 401・429） | 理由の英語の文 | 日本語と同じ |
| どの状態でも | 言語の切り替えのボタン・リンクは出さない | — |

英語にする範囲（受け入れ条件）: ログイン（`/login`）、返信画面（`/reply`）、登録画面（`/clients`・`/contacts`・`/projects`・`/sources`）、共通のヘッダー（`site-header.tsx`）、`error.tsx`・`not-found.tsx`。管理画面などこれから作る画面は最初から `defineMessages` で書く。

英語の文の例（基盤と各タスクで辞書に書く。言い回しはレビューで直してよい）:

| キー | 日本語 | 英語 |
|---|---|---|
| ログインの 401・400 | メールアドレスかパスワードが違います | Incorrect email or password |
| ログインの 429 | 試行が多すぎます。1 分ほど待ってからお試しください | Too many attempts. Please wait about a minute and try again |
| `generation_failed` | 返信案を作れませんでした。もう一度お試しください | Couldn't create a reply draft. Please try again |
| `no_match` | 登録済みの案件が見つかりません | No registered project found |
| `duplicateClientName` | この名前のクライアントは登録済みです | A client with this name already exists |
| 資料の種類 | 社内チャット・契約書・提案書 | Internal chat / Contract / Proposal |

## API

- Server Action の入力・認可・成功時の応答は変えない。利用者に見せる理由は、文ではなくキー（と差し込む値）で返す（登録の `fieldErrors` と、返信の入力・追加した資料の検証の文）。
- 新しい Route Handler は作らない。`?lang` は `src/proxy.ts` だけが扱う。

## データ

- DB のスキーマとマイグレーションは変えない。シードだけに足す。

英語のデモ用シード（組織 `demo-en`、名前 `Demo Team`）。日本語の B社の例と同じ構成:

| 種類 | 名前 | 中身 |
|---|---|---|
| ユーザー | `demo-en@example.com`（`Demo Owner`） | パスワードは `SEED_USER_PASSWORD`。`demo-en` の owner |
| クライアント | `Company B` | — |
| 案件 | `Company B - Pilot rollout` | 概要 `Trial rollout of our SaaS for a team at Company B` |
| 資料（社内チャット） | `Internal Slack - Company B pilot` | `Alex: Environment setup for the Company B pilot is on track.` / `Sam: Thanks. Let's lock in the schedule.` / `Alex: 12/10 is our internal QA. We deliver to Company B on 12/14.` / `Sam: Got it. We'll schedule the training after delivery.`（4 行） |
| 資料（契約書） | `Signed contract - Company B pilot` | `Article 1 (Purpose) This agreement sets out the terms for the trial rollout of our SaaS to a team at Company B (the "Pilot").` / `Article 2 (Term) The Pilot runs for three months from the service start date.` / `Article 3 (Fees) The fee for the Pilot is JPY 100,000 per month (excluding tax).` / `Article 4 (Support) The Pilot includes one initial training session. Additional training will be quoted separately.` / `Article 5 (Confidentiality) Neither party will disclose the other party's information obtained through the Pilot to any third party.`（5 行） |
| 案件 | `Company B - Company-wide rollout` | 概要 `Evaluating a company-wide rollout of our SaaS at Company B` |
| 資料（提案書） | `Proposal - Company B company-wide rollout` | `Rollout plan for all of Company B.` / `Covers about 300 people across all departments.` / `Roll out department by department based on the pilot results.` / `Monthly pricing based on the number of users.` |
| 相手 | `Emily Carter`（`IT Administrator`、`emily.carter@company-b.example`） | 案件: Pilot rollout |
| 相手 | `James Miller`（`Corporate Planning`、`james.miller@company-b.example`） | 案件: Pilot rollout・Company-wide rollout |
| 仮の案件の例 | クライアント `c0mpiled`、相手 `Togami`（`togami@c0mpiled.example`、案件 0 件） | `provisional-examples.ts` の `TOGAMI_EN_EXAMPLE` がメールアドレスで一致する |

デモの返信対象と指示の例（E2E と確認用スクリプトで使う）:

```
From: Emily Carter <emily.carter@company-b.example>
Hi, when will the pilot start, and is training included?
```

指示: `Briefly tell her the start date and the training terms.`

- 提供日（12/14）と社内検証日（12/10）の両方を資料に含める。返信案に 12/10（`December 10`）が入らないことを確かめる。

## 検証と公開

- 機能フラグは使わない。`?lang=en` を開かなければ、いまと同じ日本語の画面（Cookie なし）。切り戻しは各 PR の revert。
- 本番（staging を含む）ではシードを実行しない（`seed.ts` の `VERCEL_ENV` の確認）。英語のデモ用データはローカルと Preview にだけある。
- E2E のログインの回数: ログインの試行は IP ごとに 1 分 5 回まで。`demo-en` のユーザーのセッションは `auth.setup.ts` で 1 回だけログインして `DEMO_EN_SESSION_FILE` に保存し、spec では使い回す（シードのユーザーと合わせて setup で 2 回、`auth.spec.ts`・`login.spec.ts` と合わせて 4 回）。spec の中でログインしない。
  - #100（#116）の時点で、既存の E2E はログインの試行を `auth.setup.ts` 1 回・`auth.spec.ts` 2 回（chromium・mobile）・`login.spec.ts` 2 回の計 5 回使い、上限ちょうど。そのため `lang.spec.ts` の英語の誤ったパスワードは、ログインの API を `page.route` で 401 に差し替えて確かめた（実際の 401 は `login.spec.ts` が確かめる）。#106 で `demo-en` のログインを足す前に、ほかの spec のログインを減らすなど回数を収める方法を決める。
- 画面の言語だけを確かめる E2E は、シードのユーザーのセッション（`SEED_SESSION_FILE`）のまま `?lang=en` を開く（言語は Cookie で決まり、ユーザーによらない）。テストごとにブラウザーのコンテキストが分かれるので、他の spec は日本語のまま。

| 受け入れ条件 | PR で確認する証拠 |
|---|---|
| `?lang=en` でログイン・返信画面・登録画面が英語になり、ページを移っても英語のまま | E2E: `tests/e2e/lang.spec.ts`（ログイン、ページの移動）、`tests/e2e/reply-lang.spec.ts`、`tests/e2e/registration-lang.spec.ts`、`tests/e2e/demo-en.spec.ts` |
| `?lang=ja` か Cookie なしなら日本語 | E2E: `lang.spec.ts`。Vitest: `src/i18n/*.test.ts`（`parseLocale`・proxy の判定） |
| 通常の画面に言語の切り替えは出ない | E2E: `lang.spec.ts`（`lang=` を含むリンクがない）。各画面の PR のレビュー |
| 英語のデモ用シードが何度実行しても重複しない。B社の例と既存の E2E に影響しない | シードを 2 回実行して件数が変わらないこと（PR に結果を書く）。既存の E2E がそのまま通る |
| 英語の受信文と指示から英語の返信案と根拠が出る。社内検証日は入らない | Vitest: `prompt.test.ts`・`stub.test.ts`・`language.test.ts`。E2E: `demo-en.spec.ts`（スタブ）。実際の AI は `scripts/check-reply-draft.ts` の英語の例（人が実行） |
| `bellup_ai_stub=1` のスタブでも英語の例が通る | Vitest: `stub.test.ts`。E2E: `demo-en.spec.ts` |
| サーバーから返す理由の表示も英語 | E2E: `lang.spec.ts`（ログインの 401）、`reply-lang.spec.ts`（`__fail__` → `generation_failed`）、`registration-lang.spec.ts`（重複） |
| デスクトップアプリでも同じ URL で切り替わる | Vitest: `apps/desktop/src/config.test.ts`（引数から URL）。手元の `pnpm desktop:dev -- --bellup-lang=en`（人が確認） |
| `pnpm verify` が通る | CI の `verify` |

## 実装の分割

| 順 | Issue | 内容 | 触ってよい範囲 | 依存 |
|---|---|---|---|---|
| 1 | #100 | 基盤: `src/i18n/**`（`defineMessages`・`getLocale`・`getMessages`・`LocaleProvider`・`useMessages`・書式）、`src/proxy.ts`、root layout の `<html lang>` と Provider、ログイン・共通のヘッダー・`error.tsx`・`not-found.tsx` の英語化、AGENTS.md の約束 1 行、E2E `lang.spec.ts` | `apps/web/src/i18n/**`（新規）, `apps/web/src/proxy.ts`（新規）, `apps/web/src/app/layout.tsx`, `apps/web/src/app/{error,not-found}.tsx`, `apps/web/src/components/site-header.tsx`, `apps/web/src/app/login/**`, `apps/web/src/features/login/**`, `tests/e2e/lang.spec.ts`（新規）, `AGENTS.md`（「実装の約束」に 1 行） | なし |
| 2 | #101 | AI: `detectReplyLanguage`、プロンプトの `<language>`、英語のスタブ、確認用スクリプトの英語の例 | `apps/web/src/features/reply-draft/{language,prompt,stub}.ts` と各 `*.test.ts`, `apps/web/src/features/reply-draft/{ai,openai}.test.ts`（`<language>` の確認の追加だけ）, `apps/web/scripts/check-reply-draft.ts` | #56（PR #93） |
| 3 | #102 | 英語のデモ用シード（`demo-en`） | `apps/web/prisma/seed.ts` | #76（PR #94） |
| 4 | #103 | デスクトップアプリの `--bellup-lang` | `apps/desktop/src/{config,main}.ts`, `apps/desktop/src/config.test.ts`, `apps/desktop/README.md` | #83（PR #91） |
| 5 | #104 | 返信画面の英語化（理由のキー化を含む）と E2E `reply-lang.spec.ts` | `apps/web/src/app/reply/**`（`actions.ts`・`page.tsx` の認可は変えない）, `apps/web/src/features/reply-draft/schema.ts`・`attachments/schema.ts`・`attachments/add.ts`（文言の箇所だけ）と各 `*.test.ts`, `tests/e2e/reply-lang.spec.ts`（新規） | #100・#56（PR #93）・#61・#58（PR #90） |
| 6 | #105 | 登録画面の英語化（`fieldErrors` のキー化を含む）と E2E `registration-lang.spec.ts` | `apps/web/src/app/(registry)/**`, `apps/web/src/features/registration/**`, `tests/e2e/registration-lang.spec.ts`（新規） | #100・#51（PR #92）・#85 |
| 7 | #106 | デモの通しの E2E（`demo-en` のユーザーで英語の返信案・登録） | `tests/e2e/auth.setup.ts`, `tests/e2e/seed-session.ts`, `tests/e2e/demo-en.spec.ts`（新規） | #101・#102・#104・#105 |

- **#100 はすぐ渡せる**（依存なし）。#100 は他の PR が触っていないファイルだけを触る（`app/page.tsx`・`(registry)/layout.tsx` は #85 が触るので含めない）。
- **まだ作られていない画面が最初から辞書を使えるように、#100 を #78〜#81・#84・#85・#80 より先にマージする。** これらは #76（PR #94）のマージ待ちで、まだ着手されていない。#100 のマージ後に渡せば、AGENTS.md の約束に従って最初から `defineMessages` で書ける（「人が行うこと」2）。先に始まったものは、マージ後に別の issue で英語にする。
- #101 は `stub.ts`・`prompt.ts` と `ai.test.ts` を触る。`ai.ts`・`ai.test.ts`・`service.ts` を変えている PR #93（#56）のマージ後に始める。`service.ts` は触らないので #82 とは並列でよい。
- #102 は `seed.ts` を変えている PR #94（#76）のマージ後に始める。`ensureCredentialUser`・`ensureMember` を使う。
- #103 は `apps/desktop/README.md` を変えている PR #91（#83）のマージ後に始める。
- #104 は返信画面を変えている PR #93（#56）・#61（追加した資料の画面）と、`attachments/add.ts` を変えている PR #90（#58）のマージ後に始める。**#87（ブラウザーでの案内）は #104 のマージ後に始め、案内の文を最初から辞書で書く**（「人が行うこと」2）。
- #105 は登録画面を変えている PR #92（#51）と、`(registry)/layout.tsx` を変える #85 のマージ後に始める。#52（E2E だけ）とは並列でよい（既定の日本語は変わらない）。
- #106 は #101・#102・#104・#105 のマージ後。ログインは `auth.setup.ts` の 1 回だけにする。
- #95（Liquid Glass）は `globals.css` と `components/ui/` を変え、画面ファイルを避ける方針なので、どのタスクとも並列でよい。画面ファイルを触ることになったら、#100・#104・#105 と同時に渡さない。
- どのタスクも依存（`package.json`・`pnpm-lock.yaml`）を足さない。Prisma のスキーマとマイグレーションは触らない。

## 決めたこと

依頼者が決めたのは issue #96 の提案と受け入れ条件（`?lang=en` と Cookie、切り替えの UI を出さない、デスクトップアプリでも同じ URL、辞書、既定は日本語、別組織の英語のシード、AI には言語だけを渡す、スタブにも英語）。次の細部は 2026-12-05 に推奨で仮決めした。人のレビューで変わったら、この節と該当する実装タスクを直す。

1. **言語は Cookie `bellup_lang` に持ち、URL のパスには入れない。** 理由: issue のとおり同じ URL で切り替えたい。パスに入れると全ページを `app/[lang]/` に移すことになり、並行して進む画面の PR（#93・#92・#78〜#85 など）とすべて衝突し、デスクトップアプリが開く `/reply` も変わる。選ばなかった案: Next.js の公式の例の `app/[lang]/` と `next/root-params`（上の理由）、`Accept-Language` での自動の切り替え（issue の対象外）。
2. **`?lang` は `src/proxy.ts` で受け、Cookie を書いて `?lang` を除いた URL に 307 で移す。** matcher は `?lang` があるときだけ。理由: 1 か所で全ページに効き、最初の表示から Cookie の言語で描ける。URL から `lang` が消えるので、`/login?next=` や画面の録画に残らない。matcher で絞るので、通常のリクエストには何も足さない。選ばなかった案: 各ページで `searchParams` を読む（全ページに同じ処理が要り、Server Component からは Cookie を書けない）、Server Action で書く（ボタンが要る）、リダイレクトせずに Cookie だけ書く（最初の表示だけ日本語になる）。
3. **`?lang=ja` は Cookie を消す。** `ja`・`en` 以外の値は何もしない。理由: 受け入れ条件「Cookie がなければ日本語」と同じ状態に戻す。
4. **辞書は画面・機能ごとのファイルに `defineMessages({ ja, en })` で書き、ja を正として en を型で確かめる。** 理由: 並行して作る画面が 1 つの辞書ファイルを取り合わない。既存の `messages.ts` の置き場所を変えずに済む。翻訳の欠けを `tsc` で見つけられる。選ばなかった案: 公式の例の JSON の辞書を 1 言語 1 ファイル（全画面が同じファイルを触る）、`next-intl` などのライブラリ（依存の追加と全画面の書き換えが要り、2 言語の隠し機能には大きすぎる）。
5. **クライアントは辞書を直接 import し、言語だけを `LocaleProvider` で渡す。** 理由: 差し込む値を受け取る関数（例 `deleteConfirm(name)`）は Server Component から Client Component の props に渡せない。両言語が JS に入るが画面ごとに数 KB。選ばなかった案: サーバーで辞書を引いて props で渡す（関数を渡せず、深い部品まで props が要る）。
6. **root layout で `cookies()` を読むので、全ページが動的な描画になる。** 理由: いまのページはほぼすべてセッションを読み、すでに動的。静的なページを残す必要が出たら、そのページだけ言語を Provider の外で決める。
7. **サーバーから返す理由はキー（と差し込む値）で返し、画面で辞書を引く。** 理由: AGENTS.md の「利用者に見せる理由（例 `expired`）を返す」に合い、サーバーで言語を知る必要がない。zod のクライアント側の検証も同じ経路になる。選ばなかった案: Server Action が Cookie を読んで文を返す（zod のスキーマを言語ごとに作る必要があり、クライアント側の検証と表示が分かれる）。
8. **デスクトップアプリは起動引数 `--bellup-lang=en|ja` を最初に開く URL の `?lang=` にする。** 理由: URL 欄がないので「同じ URL を開く」手段が要る。Cookie は Electron のセッションに残るので一度でよい。画面に UI を出さない。選ばなかった案: ビルド時の環境変数（デモのたびにビルドし直す）、実行時の環境変数（Finder から開くと渡せない）、メニューの項目（見える UI になる）、`--lang`（Chromium の既存のスイッチと同じ名前）。
9. **英語のデモ用データは別組織 `demo-en` と専用のユーザー `demo-en@example.com` にする。** 理由: いまの組織は最も古い所属で決まるので、専用のユーザーなら切り替えの操作なしに英語のデータだけを使える。既存のユーザー・組織・E2E に影響しない。選ばなかった案: シードのユーザーを `demo-en` にも所属させる（`activeOrganizationId` はセッションの行に残り、E2E で共有しているセッションの組織が変わる）、`sample-team` に英語のデータを足す（照合と既存の E2E の件数が変わる）。
10. **デモ用データの名前は英語圏の架空の名前にする**（`Company B`・`Emily Carter`・`James Miller`、社内チャットは `Alex`・`Sam`）。構成・日付（12/10 社内検証、12/14 提供）・条件（初回トレーニング 1 回、月額 100,000 円）は B社の例と同じ。理由: 英語のデモで自然に見え、日本語の例と見比べて同じ振る舞いを確かめられる。
11. **返信の言語は返信対象から決め、画面の言語は AI に渡さない。** 返信対象と指示の言語が違うときは返信対象に合わせる（いまの「返信の書き方 1」と同じ）。理由: issue の「AI への指示に言語だけを渡す」を、プロンプトの形を変えずに 1 行で満たす。日本語の画面で英語のメールに返信する使い方も変わらない。選ばなかった案: 画面の言語を渡す（日本語の画面で英語のメールに日本語の返信案が出る）、system を英語にした別のプロンプト（2 つを同じ品質に保つ手間がかかる）、言語を `ReplyPromptInput` に足して呼び出し元で決める（`service.ts` を触り、#82 と衝突する）。
12. **E2E の `demo-en` のログインは `auth.setup.ts` で 1 回だけ。** 理由: ログインの試行は IP ごとに 1 分 5 回まで。spec ごとにログインすると上限に当たる。画面の言語だけの確認は、シードのユーザーのセッションのまま `?lang=en` で行う。

### 人が判断すべき点

- **デモ用データの名前と中身**（決めたこと 10）。英語圏の名前でよいか、日本語の例をローマ字にした名前（`Ichiro Sato`）にするか。
- **デモを撮る環境。** 推奨はローカル（実際の AI の API キーを使える）。Preview は API キーがなくスタブだけ（reply-draft.md の決めたこと 4）。staging・本番ではシードが走らないので、英語のデモ用データはない。staging で撮るなら、データの入れ方を別に決める。
- **分割の順序**: #100 を #78〜#81・#84・#85・#80 より先にマージし、#87 を #104 の後に回してよいか（「実装の分割」）。
- **管理画面などの英語の文言を作るか。** 受け入れ条件はログイン・返信・登録だけ。新しい画面に en を書く手間（画面ごとに数十行）を許すか、新しい画面は ja だけを書き en は ja と同じ文にするか（型は通る）。推奨は en も書く（デモで管理画面を写すとき困らない）。
- **返信対象と指示の言語が違うとき**（決めたこと 11）に返信対象に合わせてよいか。
- **英語の文言の言い回し**（「画面」の表）。ネイティブのレビューをするか。

### 人が行うこと

1. #100 のマージ後、まだ着手していない画面の issue（#78〜#81・#84・#85・#80）に「文言は `defineMessages({ ja, en })` で書く（docs/designdoc/demo-english.md）」と 1 行足し、触ってよい範囲に画面ごとの `messages.ts` を含める。
2. #87 の依存に #104 を足す（#104 の後に始め、案内の文を辞書で書く）。
3. 依存がマージされた実装タスクに `agent-ready` を付ける（この設計メモの PR ではラベルを付けていない）。
4. #101 のマージ後、実際の AI で英語の例を確かめる: `OPENAI_API_KEY=... pnpm --filter web exec tsx scripts/check-reply-draft.ts`（Claude は `AI_PROVIDER=anthropic ANTHROPIC_API_KEY=...`）。英語の返信案に `December 14` と研修 1 回が根拠付きで入り、`December 10` が入らないことを見る。
5. デモ動画の撮影（すべてのタスクのマージ後、ローカル）:
   1. `.env` に `SEED_USER_EMAIL`・`SEED_USER_PASSWORD` と AI の API キーを入れ、`pnpm --filter web exec prisma db seed`（何度実行してもよい）。
   2. `pnpm dev` で Web を起動し、ブラウザーで `http://localhost:3000/login?lang=en` を開いて `demo-en@example.com` でログインする（登録画面を写すときはこのブラウザーで）。
   3. 別のターミナルで `pnpm desktop:dev -- --bellup-lang=en` を起動し、デスクトップアプリでも `demo-en@example.com` でログインする。
   4. 英語のメール（「データ」の返信対象の例）をコピーし、⌘⇧B で返信画面を開いて返信案を作る。
   5. 撮影後、日本語に戻すときはブラウザーで `?lang=ja` を開き、デスクトップアプリは `--bellup-lang=ja` で一度起動する。

## 成功指標

デモの準備のための変更で、利用の指標はないため、なし（issue #96 のとおり）。
