import { detectReplyLanguage } from "./language";
import type { ReplyPromptInput } from "./prompt";
import { STUB_PROVISIONAL_COMMIT_INSTRUCTION, STUB_PROVISIONAL_INSTRUCTION } from "./provisional-examples";
import { INSTRUCTION_SOURCE_ID, type ModelOutput, REPLY_TARGET_SOURCE_ID } from "./schema";
import type { CandidateProject, CandidateSource } from "./types";

// テストで AI の代わりに返す固定の応答（docs/designdoc/reply-draft.md の「テストで AI の応答を差し替える」）。
// 引用は渡された資料の本文から作るので、シードの文言が少し変わっても検証を通る。
// 仮の案件（docs/designdoc/provisional-reply.md の「テストで AI の応答を差し替える」）では、
// 返信対象と指示の本文から引用を作る。
// 返信対象が英語なら英語の応答を返す（docs/designdoc/demo-english.md の「テストで AI の応答を差し替える（英語）」）。

/** スタブを使うかを決める Cookie の名前。値が "1" のとき */
export const AI_STUB_COOKIE = "bellup_ai_stub";
/** スタブが応答したときの `model` */
export const STUB_MODEL = "stub";

/** 失敗を返す指示 */
export const STUB_FAIL_INSTRUCTION = "__fail__";
/** これを含む指示には日付のない応答を返す（例「日程は確認中と伝えて」） */
export const STUB_PENDING_KEYWORD = "確認中";
/** 返信対象が英語のとき、これを含む指示（大文字・小文字を区別しない）には日付のない応答を返す */
export const STUB_PENDING_KEYWORD_EN = "being confirmed";

/**
 * スタブを使うか。`VERCEL_ENV` が "production" でなく、Cookie `bellup_ai_stub` が "1" のときだけ true。
 * 本番（staging を含む）では Cookie があっても使わない。
 */
export function shouldUseAiStub({
  vercelEnv,
  stubCookie,
}: {
  vercelEnv: string | undefined;
  stubCookie: string | undefined;
}): boolean {
  return vercelEnv !== "production" && stubCookie === "1";
}

/** 相手への提供日（例「12/14にB社へ提供」）。社内検証の日付（「12/10は社内検証」）には当たらない */
const DELIVERY_DATE_PATTERN = /(\d{1,2})\/(\d{1,2})に[^。\n]*?提供/;
/** 研修の条件（例「初回トレーニング1回を含む」） */
const TRAINING_PATTERN = /[^。\n、]*トレーニング(\d+)回[^。\n、]*/;

/**
 * 相手への提供日（例 `We deliver to Company B on 12/14`）。社内検証の日付（`12/10 is our internal QA.`）には当たらない
 */
const EN_DELIVERY_DATE_PATTERN = /(?:\bWe\s+)?\bdeliver[^.\n]*?\bon (\d{1,2})\/(\d{1,2})\b/i;
/** 研修の条件（例 `The Pilot includes one initial training session.`） */
const EN_TRAINING_PATTERN = /\bThe\b[^.\n]*?\b(one|two|three|four|five|\d+) initial training sessions?\./i;
const EN_MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

function findQuote(sources: readonly CandidateSource[], pattern: RegExp) {
  for (const source of sources) {
    const match = pattern.exec(source.body);
    if (match) return { source, match };
  }
  return null;
}

function honorific(contactName: string): string {
  const familyName = contactName.trim().split(/\s+/)[0] ?? contactName;
  return `${familyName}様`;
}

/** 差出人の行（例「From: 森 <mori@example.org>」「Togami <togami@c0mpiled.example>」）の名前 */
const SENDER_PATTERN = /^(?:From:\s*)?([^<>@\n]*?[^\s<>@:])\s*<[^<>\s@]+@[^<>\s]+>/im;

/** 返信対象から読み取れる差出人の名前。なければ null */
function findSenderName(targetText: string): string | null {
  return SENDER_PATTERN.exec(targetText)?.[1]?.trim() || null;
}

/**
 * 宛名に使う名前。登録済みの相手の名前（姓）が返信対象にあればそれ、なければ差出人の行の名前。
 * 返信対象に名前がなければ null（宛名を書かない）
 */
function findAddresseeName(input: ReplyPromptInput): string | null {
  if (input.contact) {
    const familyName = input.contact.name.trim().split(/\s+/)[0] ?? "";
    if (familyName !== "" && input.targetText.includes(familyName)) return familyName;
  }
  return findSenderName(input.targetText);
}

/** 依頼の文として引用する行。メールアドレスを含まない最も長い行（なければ返信対象の全体） */
function findRequestLine(targetText: string): string {
  const lines = targetText
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "" && !line.includes("@"));
  const longest = lines.reduce<string | null>((best, line) => (!best || line.length > best.length ? line : best), null);
  return longest ?? targetText.trim();
}

/** 指示のうち「確認する」と書かれた部分（例「日程を確認する」）。区切りは句読点と改行 */
function findConfirmClauses(instruction: string): string[] {
  return instruction
    .split(/[。、\n.!?！？]/)
    .map((clause) => clause.trim())
    .filter((clause) => /確認/.test(clause));
}

/** 確認待ちの項目。「日程を確認する」→「日程（当日の予定）」 */
function toPendingItem(clause: string): string {
  const subject = clause.replace(/を?(?:確認(?:する|します|して)?.*)$/, "").trim() || clause;
  return /日程|予定|スケジュール/.test(subject) ? `${subject}（当日の予定）` : subject;
}

function truncate(text: string, maxLength: number): string {
  return text.length <= maxLength ? text : `${text.slice(0, maxLength)}…`;
}

/** 仮の案件の応答を返すか。候補の案件が 0 件か、案件を選び直していないときの `__provisional__`・`__provisional_commit__` */
function shouldReturnProvisional(input: ReplyPromptInput, instruction: string): boolean {
  if (input.projects.length === 0) return true;
  const isProvisionalInstruction =
    instruction === STUB_PROVISIONAL_INSTRUCTION || instruction === STUB_PROVISIONAL_COMMIT_INSTRUCTION;
  return isProvisionalInstruction && input.allowProvisional === true;
}

/**
 * 仮の案件の応答。返信対象と指示の本文から引用を作る。
 * - 依頼の文（返信対象）を「分かっていること」に、指示の「確認する」を「確認待ち」に入れる
 * - 指示があれば参加の意向の文の根拠にする。返信対象に名前がなければ宛名を書かない
 * - `__provisional_commit__` は返信対象だけを根拠にした「参加します」を含める（サーバーの検証で拒否される）
 */
function createProvisionalStubOutput(input: ReplyPromptInput, instruction: string): ModelOutput {
  const english = detectReplyLanguage(input.targetText) === "en";
  const isStubInstruction =
    instruction === STUB_PROVISIONAL_INSTRUCTION || instruction === STUB_PROVISIONAL_COMMIT_INSTRUCTION;
  const requestLine = findRequestLine(input.targetText);
  const addressee = findAddresseeName(input);

  const citations: ModelOutput["citations"] = [{ id: "c1", sourceId: REPLY_TARGET_SOURCE_ID, quote: requestLine }];
  const instructionCitationIds: string[] = [];
  if (instruction !== "" && !isStubInstruction) {
    citations.push({ id: "c2", sourceId: INSTRUCTION_SOURCE_ID, quote: instruction });
    instructionCitationIds.push("c2");
  }

  const segments: ModelOutput["segments"] = [];
  if (english) {
    if (addressee) segments.push({ text: `Dear ${addressee},\n\n`, citationIds: [] });
    segments.push({ text: "Thank you for reaching out to me. ", citationIds: ["c1"] });
    if (instruction === STUB_PROVISIONAL_COMMIT_INSTRUCTION) {
      segments.push({ text: "I will attend. ", citationIds: ["c1"] });
    } else {
      segments.push({ text: "I would love to take part. ", citationIds: instructionCitationIds });
    }
    segments.push({ text: "Let me confirm the schedule and get back to you.\n\nBest regards,", citationIds: [] });
  } else {
    if (addressee) segments.push({ text: `${addressee}様\n\n`, citationIds: [] });
    segments.push({ text: "ご連絡いただきありがとうございます。", citationIds: ["c1"] });
    if (instruction === STUB_PROVISIONAL_COMMIT_INSTRUCTION) {
      segments.push({ text: "参加します。", citationIds: ["c1"] });
    } else {
      segments.push({ text: "ぜひ参加したいと考えております。", citationIds: instructionCitationIds });
    }
    segments.push({
      text: "日程を確認のうえ、改めてご連絡いたします。\n\nどうぞよろしくお願いいたします。",
      citationIds: [],
    });
  }

  const confirmClauses = isStubInstruction ? [] : findConfirmClauses(instruction);
  const pending = confirmClauses.length > 0 ? confirmClauses.map(toPendingItem) : ["日程（当日の予定）"];

  return {
    projectId: null,
    citations,
    segments,
    provisional: {
      projectName: truncate(requestLine.replace(/[。．.？?！!]+$/, ""), 40),
      projectSummary: english ? "A new request in the reply target" : "返信対象の新しい依頼への対応",
      known: [{ text: requestLine, citationIds: ["c1"] }],
      pending,
    },
    inferredContact: input.contact
      ? null
      : { clientName: null, contactName: findSenderName(input.targetText), contactTitle: null },
  };
}

/**
 * 指示の文で応答を選ぶ。渡された資料の本文から引用を作る。案件は候補の最初のもの。
 * - 「__fail__」→ 失敗（null）
 * - 候補の案件が 0 件、または案件を選び直していないときの「__provisional__」→ 仮の案件の応答
 * - 「__provisional_commit__」（同上）→ 根拠のない確定の言い方を含む仮の案件の応答（検証で拒否される）
 * - 「確認中」を含む（例「日程は確認中と伝えて」）→ 日付のない応答
 * - それ以外（例「開始日と研修の条件を短く伝えて」）→ B社の例（12月14日と初回トレーニング1回、根拠 ①②）。
 *   資料に提供日・研修の条件がなければ、その文を省く。追加した資料（`attachments`）を先に、案件の資料を後に探す
 *   （docs/designdoc/reply-attachments.md の「テストで AI の応答を差し替える」）
 * 相手が未登録（`contact` が null）なら、返信対象に名前があるときだけ宛名を書く。
 * 返信対象が英語なら `createEnglishStubOutput` の英語の応答を返す
 */
export function createStubOutput(input: ReplyPromptInput): ModelOutput | null {
  const instruction = input.instruction.trim();
  if (instruction === STUB_FAIL_INSTRUCTION) return null;
  if (shouldReturnProvisional(input, instruction)) return createProvisionalStubOutput(input, instruction);
  const project = input.projects[0];
  if (!project) return null;

  const addressee = input.contact ? input.contact.name : findSenderName(input.targetText);
  if (detectReplyLanguage(input.targetText) === "en") {
    return createEnglishStubOutput(input, instruction, project, addressee);
  }
  const greeting = {
    text: `${addressee ? `${honorific(addressee)}\n\n` : ""}お世話になっております。\n\n`,
    citationIds: [],
  };
  const closing = { text: "\n\nどうぞよろしくお願いいたします。", citationIds: [] };

  if (instruction.includes(STUB_PENDING_KEYWORD)) {
    return {
      projectId: project.id,
      citations: [],
      segments: [
        greeting,
        { text: "提供開始日は現在確認中です。確定しましたら改めてご連絡いたします。", citationIds: [] },
        closing,
      ],
      provisional: null,
      inferredContact: null,
    };
  }

  const citations: ModelOutput["citations"] = [];
  const segments: ModelOutput["segments"] = [greeting];

  // 追加した資料を先に探す。なければ今のまま案件の資料だけ
  const sources = [...(input.attachments ?? []), ...project.sources];
  const delivery = findQuote(sources, DELIVERY_DATE_PATTERN);
  if (delivery) {
    const [quote, month, day] = delivery.match;
    citations.push({ id: "c1", sourceId: delivery.source.id, quote });
    segments.push({ text: `提供開始日は${Number(month)}月${Number(day)}日を予定しております。`, citationIds: ["c1"] });
  }

  const training = findQuote(sources, TRAINING_PATTERN);
  if (training) {
    const [quote, count] = training.match;
    citations.push({ id: "c2", sourceId: training.source.id, quote: quote.trim() });
    segments.push({ text: `初回トレーニング${Number(count)}回が含まれております。`, citationIds: ["c2"] });
  }

  if (!delivery && !training) {
    segments.push({ text: "ご質問の件は現在確認中です。確認でき次第ご連絡いたします。", citationIds: [] });
  }
  segments.push(closing);

  return { projectId: project.id, citations, segments, provisional: null, inferredContact: null };
}

function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? name;
}

/**
 * 返信対象が英語のときの応答（docs/designdoc/demo-english.md の「テストで AI の応答を差し替える（英語）」）。
 * - `being confirmed` を含む指示 → 日付のない応答
 * - それ以外 → 提供日（`December 14`、根拠は社内チャットの `We deliver to Company B on 12/14`）と
 *   研修（根拠は契約書の `The Pilot includes one initial training session.`）。資料になければその文を省く
 * 宛名は相手の名前の最初の語（`Dear Emily,`）。名前がなければ宛名を書かない
 */
function createEnglishStubOutput(
  input: ReplyPromptInput,
  instruction: string,
  project: CandidateProject,
  addressee: string | null,
): ModelOutput {
  const greeting = {
    text: `${addressee ? `Dear ${firstName(addressee)},\n\n` : ""}Thank you for your message.\n\n`,
    citationIds: [],
  };
  const closing = { text: "\n\nBest regards,", citationIds: [] };

  if (instruction.toLowerCase().includes(STUB_PENDING_KEYWORD_EN)) {
    return {
      projectId: project.id,
      citations: [],
      segments: [
        greeting,
        {
          text: "The start date is still being confirmed. We will let you know once it is fixed.",
          citationIds: [],
        },
        closing,
      ],
      provisional: null,
      inferredContact: null,
    };
  }

  const citations: ModelOutput["citations"] = [];
  const sentences: ModelOutput["segments"] = [];

  const sources = [...(input.attachments ?? []), ...project.sources];
  const delivery = findQuote(sources, EN_DELIVERY_DATE_PATTERN);
  const monthName = delivery ? EN_MONTH_NAMES[Number(delivery.match[1]) - 1] : undefined;
  if (delivery && monthName) {
    const [quote, , day] = delivery.match;
    citations.push({ id: "c1", sourceId: delivery.source.id, quote });
    sentences.push({ text: `We plan to start the service on ${monthName} ${Number(day)}.`, citationIds: ["c1"] });
  }

  const training = findQuote(sources, EN_TRAINING_PATTERN);
  if (training) {
    const [quote, count = ""] = training.match;
    const plural = /^(?:one|1)$/i.test(count) ? "" : "s";
    citations.push({ id: "c2", sourceId: training.source.id, quote });
    sentences.push({
      text: `The pilot includes ${count.toLowerCase()} initial training session${plural}.`,
      citationIds: ["c2"],
    });
  }

  if (sentences.length === 0) {
    sentences.push({ text: "We are checking on your question and will get back to you shortly.", citationIds: [] });
  }
  // 文は行で区切る（設計メモの応答の例）
  const segments = sentences.map((sentence, index) =>
    index < sentences.length - 1 ? { ...sentence, text: `${sentence.text}\n` } : sentence,
  );

  return {
    projectId: project.id,
    citations,
    segments: [greeting, ...segments, closing],
    provisional: null,
    inferredContact: null,
  };
}
