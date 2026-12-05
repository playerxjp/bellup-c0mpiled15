import type { ReplyPromptInput } from "./prompt";
import type { ModelOutput } from "./schema";
import type { CandidateSource } from "./types";

// テストで AI の代わりに返す固定の応答（docs/designdoc/reply-draft.md の「テストで AI の応答を差し替える」）。
// 引用は渡された資料の本文から作るので、シードの文言が少し変わっても検証を通る。

/** スタブを使うかを決める Cookie の名前。値が "1" のとき */
export const AI_STUB_COOKIE = "bellup_ai_stub";
/** スタブが応答したときの `model` */
export const STUB_MODEL = "stub";

/** 失敗を返す指示 */
export const STUB_FAIL_INSTRUCTION = "__fail__";
/** これを含む指示には日付のない応答を返す（例「日程は確認中と伝えて」） */
export const STUB_PENDING_KEYWORD = "確認中";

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

/**
 * 指示の文で応答を選ぶ。渡された資料の本文から引用を作る。案件は候補の最初のもの。
 * - 「__fail__」→ 失敗（null）
 * - 「確認中」を含む（例「日程は確認中と伝えて」）→ 日付のない応答
 * - それ以外（例「開始日と研修の条件を短く伝えて」）→ B社の例（12月14日と初回トレーニング1回、根拠 ①②）。
 *   資料に提供日・研修の条件がなければ、その文を省く。追加した資料（`attachments`）を先に、案件の資料を後に探す
 *   （docs/designdoc/reply-attachments.md の「テストで AI の応答を差し替える」）
 */
export function createStubOutput(input: ReplyPromptInput): ModelOutput | null {
  const instruction = input.instruction.trim();
  const project = input.projects[0];
  if (instruction === STUB_FAIL_INSTRUCTION || !project) return null;
  // 仮の案件（相手が未登録）の応答は #55 で実装する
  if (!input.contact) throw new Error("not implemented");

  const greeting = { text: `${honorific(input.contact.name)}\n\nお世話になっております。\n\n`, citationIds: [] };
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
