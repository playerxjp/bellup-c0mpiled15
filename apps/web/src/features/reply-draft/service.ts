import { z } from "zod";
import type { ReplyGenerator } from "./ai";
import { markAttachmentSources, toAttachmentSources, withAttachmentSources } from "./attachments/sources";
import type { AttachmentInput } from "./attachments/types";
import { type ModelOutputInvalidReason, numberCitations, toPlainText, validateModelOutput } from "./citations";
import { loadMatchCandidates } from "./match";
import type { ReplyPromptInput } from "./prompt";
import { recordReplyCopy, saveReplyDraft } from "./record";
import type { ModelOutput } from "./schema";
import { generateReplyDraftInputSchema, recordReplyCopyInputSchema, SOURCES_TOTAL_MAX_LENGTH } from "./schema";
import type {
  CandidateProject,
  CandidateSource,
  Db,
  GenerateReplyDraftFieldErrors,
  GenerateReplyDraftResult,
  RecordReplyCopyFieldErrors,
  RecordReplyCopyResult,
  ReplyDraftView,
  ReplyGenerationFailure,
} from "./types";

// 返信案を作る流れと、Server Action（src/app/reply/actions.ts）の中身（docs/designdoc/reply-draft.md の「API」）。
// Server Action は認可の関数と DB・生成を渡して呼ぶだけにし、順序と結果の返し方をここで Vitest で確かめる。

export type CreateReplyDraftDeps = {
  db: Db;
  generator: ReplyGenerator;
};

export type CreateReplyDraftInput = {
  organizationId: string;
  userId: string;
  /** 前後の空白を除いたもの */
  targetText: string;
  instruction: string;
  /** 案件を選び直したときだけ */
  projectId?: string;
  /** この返信で追加した資料（検証を通ったもの）。省略は空と同じ（docs/designdoc/reply-attachments.md の「API」） */
  attachments?: AttachmentInput[];
};

export type CreateReplyDraftOutcome =
  | { ok: true; draft: ReplyDraftView }
  /** `project_not_found` は照合した相手の案件でない `projectId`。Server Action は `notFound()` を呼ぶ */
  | { ok: false; reason: "no_match" | "sources_too_large" | "generation_failed" | "project_not_found" };

/** 生成に送る資料の本文の合計の文字数（JavaScript の文字列長） */
function totalSourceLength(projects: readonly CandidateProject[]): number {
  return projects.reduce(
    (total, project) => total + project.sources.reduce((sum, source) => sum + source.body.length, 0),
    0,
  );
}

type CheckedReplyWithAttachments =
  | { ok: true; output: ModelOutput; model: string; project: CandidateProject }
  | { ok: false; cause: ReplyGenerationFailure | ModelOutputInvalidReason };

/**
 * 生成して出力を検証する（`ai.ts` の `generateCheckedReply` と同じ流れ）。AI には追加した資料を案件の資料とは
 * 別に渡し、検証では候補の各案件の資料の後ろに追加した資料を並べる。返す `project.sources` にも追加した資料が並ぶ
 */
async function generateWithAttachments(
  generator: ReplyGenerator,
  input: ReplyPromptInput & { attachments: CandidateSource[] },
): Promise<CheckedReplyWithAttachments> {
  const generation = await generator.generate(input);
  if (!generation.ok) return { ok: false, cause: generation.reason };
  const validation = validateModelOutput(generation.output, withAttachmentSources(input.projects, input.attachments));
  if (!validation.ok) return { ok: false, cause: validation.reason };
  return { ok: true, output: generation.output, model: generation.model, project: validation.project };
}

/** 照合 → 生成 → 検証 → 記録 の順に呼ぶ。認可は呼び出し側（Server Action）で済ませておく */
export async function createReplyDraft(
  deps: CreateReplyDraftDeps,
  input: CreateReplyDraftInput,
): Promise<CreateReplyDraftOutcome> {
  const candidates = await loadMatchCandidates(deps.db, input.organizationId, input.targetText);
  // 相手が見つからない・相手に案件がない は、どちらも「登録済みの案件が見つかりません」
  if (!candidates) return { ok: false, reason: "no_match" };

  let projects = candidates.projects;
  if (input.projectId !== undefined) {
    const selected = projects.find((project) => project.id === input.projectId);
    if (!selected) return { ok: false, reason: "project_not_found" };
    projects = [selected];
  }

  if (totalSourceLength(projects) > SOURCES_TOTAL_MAX_LENGTH) return { ok: false, reason: "sources_too_large" };

  // 追加した資料は入力で受け取ったものだけを使い、DB からは読まない（docs/designdoc/reply-attachments.md の「AI」）
  const attachments = input.attachments ?? [];
  const attachmentSources = toAttachmentSources(attachments);
  const checked = await generateWithAttachments(deps.generator, {
    targetText: input.targetText,
    instruction: input.instruction,
    client: { name: candidates.client.name },
    contact: { name: candidates.contact.name, title: candidates.contact.title },
    projects,
    attachments: attachmentSources,
  });
  if (!checked.ok) {
    // 失敗の内訳は DB に記録せず、サーバーのログにだけ出す（返信対象などの本文は出さない）
    console.warn("reply draft generation failed", { cause: checked.cause });
    return { ok: false, reason: "generation_failed" };
  }

  const { project } = checked;
  const numbered = numberCitations(checked.output, project.sources);
  const numberedSources = markAttachmentSources(numbered.sources, attachments);
  const plainText = toPlainText(numbered.segments);

  const { id } = await saveReplyDraft(deps.db, {
    organizationId: input.organizationId,
    userId: input.userId,
    matchStatus: "matched",
    contactId: candidates.contact.id,
    projectId: project.id,
    clientName: candidates.client.name,
    contactName: candidates.contact.name,
    contactTitle: candidates.contact.title,
    contactInferred: false,
    projectName: project.name,
    projectSummary: project.summary,
    targetText: input.targetText,
    instruction: input.instruction,
    segments: numbered.segments,
    generatedText: plainText,
    knownItems: null,
    pendingItems: null,
    sources: numberedSources.map(({ attachment, ...source }) =>
      attachment ? { ...source, sourceId: null, attachment } : source,
    ),
    attachments: attachments.map((attachment, index) => ({
      position: index + 1,
      method: attachment.method,
      kind: attachment.kind,
      name: attachment.name,
      body: attachment.body,
      fileFormat: attachment.fileFormat ?? null,
      fileSize: attachment.fileSize ?? null,
      pageOffsets: attachment.pageOffsets,
      cited: numberedSources.some((source) => source.attachment?.position === index + 1),
    })),
    model: checked.model,
  });

  return {
    ok: true,
    draft: {
      id,
      matchStatus: "matched",
      client: { name: candidates.client.name, status: "registered" },
      contact: { name: candidates.contact.name, title: candidates.contact.title, status: "registered" },
      project: { id: project.id, name: project.name, summary: project.summary },
      // 選び直したあとも、ほかの候補に戻せるよう照合した相手の案件をすべて返す
      projectCandidates: candidates.projects.map(({ id: projectId, name }) => ({ id: projectId, name })),
      provisional: null,
      projectChoices: [],
      sources: numberedSources.map(({ ref, origin, kind, name, quote, attachment }) => ({
        ref,
        origin,
        kind,
        name,
        quote,
        ...(attachment && { attachment: { page: attachment.page } }),
      })),
      segments: numbered.segments,
      plainText,
    },
  };
}

// --- Server Action の中身 ---

/** 認可を通った利用者と、いまの組織 */
export type ReplyDraftActor = { organizationId: string; userId: string };

export type ReplyDraftActionDeps = {
  db: Db;
  /**
   * 認可。いまの組織を決めて `requireMembership` を呼ぶ。未ログイン・所属なしは例外を投げる。
   * DB に触れる前に最初に呼ぶ。
   */
  authorize(): Promise<ReplyDraftActor>;
};

/** Server Action が `notFound()` を呼ぶ結果 */
export type NotFoundOutcome = { ok: false; reason: "not_found" };

/** `generateReplyDraft` の中身。認可 → 入力の検証 → `createReplyDraft` */
export async function runGenerateReplyDraft(
  deps: ReplyDraftActionDeps & { createGenerator(): ReplyGenerator | Promise<ReplyGenerator> },
  rawInput: unknown,
): Promise<GenerateReplyDraftResult | NotFoundOutcome> {
  const actor = await deps.authorize();

  const parsed = generateReplyDraftInputSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      reason: "invalid",
      fieldErrors: z.flattenError(parsed.error).fieldErrors as GenerateReplyDraftFieldErrors,
    };
  }

  const outcome = await createReplyDraft(
    { db: deps.db, generator: await deps.createGenerator() },
    {
      organizationId: actor.organizationId,
      userId: actor.userId,
      targetText: parsed.data.targetText,
      instruction: parsed.data.instruction,
      projectId: parsed.data.projectId,
      attachments: parsed.data.attachments,
    },
  );
  if (outcome.ok) return outcome;
  if (outcome.reason === "project_not_found") return { ok: false, reason: "not_found" };
  return { ok: false, reason: outcome.reason };
}

/** `recordReplyCopy` の中身。認可 → 入力の検証 → 同じ組織の記録にだけコピーを記録する */
export async function runRecordReplyCopy(
  deps: ReplyDraftActionDeps,
  rawInput: unknown,
): Promise<RecordReplyCopyResult | NotFoundOutcome> {
  const actor = await deps.authorize();

  const parsed = recordReplyCopyInputSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      reason: "invalid",
      fieldErrors: z.flattenError(parsed.error).fieldErrors as RecordReplyCopyFieldErrors,
    };
  }

  const result = await recordReplyCopy(deps.db, actor.organizationId, parsed.data);
  if (result === "not_found") return { ok: false, reason: "not_found" };
  return { ok: true };
}
