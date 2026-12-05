import { z } from "zod";
import { generateCheckedDraft, type ReplyGenerator } from "./ai";
import { markAttachmentSources, toAttachmentSources } from "./attachments/sources";
import type { AttachmentInput } from "./attachments/types";
import { numberCitations, toPlainText } from "./citations";
import { recordReplyDraftFailure } from "./failure";
import { loadOrganizationProject, loadProjectChoices, loadReplyContext } from "./match";
import { buildProvisionalSources, numberProvisionalCitations } from "./provisional";
import { type ReplyDraftRecord, recordReplyCopy, saveReplyDraft } from "./record";
import {
  generateReplyDraftInputSchema,
  type ModelOutput,
  type ProjectScope,
  recordReplyCopyInputSchema,
  SOURCES_TOTAL_MAX_LENGTH,
} from "./schema";
import type {
  CandidateProject,
  Db,
  GenerateReplyDraftFieldErrors,
  GenerateReplyDraftResult,
  NumberedSource,
  RecordReplyCopyFieldErrors,
  RecordReplyCopyResult,
  ReplyContext,
  ReplyDraftView,
} from "./types";

// 返信案を作る流れと、Server Action（src/app/reply/actions.ts）の中身（docs/designdoc/reply-draft.md の「API」、
// 仮の案件は docs/designdoc/provisional-reply.md の「API」）。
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
  /**
   * `projectId` の範囲（docs/designdoc/provisional-reply.md の「API」）。`contact`（既定）は照合した相手の案件
   * （「案件を選び直す」）、`organization` は組織のすべての案件（「既存の案件を選ぶ」）
   */
  projectScope?: ProjectScope;
  /** この返信で追加した資料（検証を通ったもの）。省略は空と同じ（docs/designdoc/reply-attachments.md の「API」） */
  attachments?: AttachmentInput[];
};

export type CreateReplyDraftOutcome =
  | { ok: true; draft: ReplyDraftView }
  /**
   * `project_not_found` は `projectScope` の範囲にない `projectId`（照合した相手の案件でない、または組織の案件でない）。
   * Server Action は `notFound()` を呼ぶ。`no_match` は仮の案件で作るようになって返さない（型からは消さない）
   */
  | { ok: false; reason: "no_match" | "sources_too_large" | "generation_failed" | "project_not_found" };

/** 生成に送る資料の本文の合計の文字数（JavaScript の文字列長） */
function totalSourceLength(projects: readonly CandidateProject[]): number {
  return projects.reduce(
    (total, project) => total + project.sources.reduce((sum, source) => sum + source.body.length, 0),
    0,
  );
}

type RegisteredParty = {
  client: { id: string; name: string };
  contact: { id: string; name: string; title: string | null };
};

/** 照合した相手（登録済み）。相手が一致しなければ null */
function registeredParty(context: ReplyContext): RegisteredParty | null {
  switch (context.kind) {
    case "matched":
      return { client: context.candidates.client, contact: context.candidates.contact };
    case "contact_only":
      return { client: context.client, contact: context.contact };
    case "unknown":
      return null;
  }
}

/** AI に渡す案件の候補と、画面の「案件を選び直す」の候補 */
type ProjectPlan = {
  projects: CandidateProject[];
  /** 選んだ案件のクライアント（「既存の案件を選ぶ」で、相手が未登録のときに表示する） */
  selectedClient: { id: string; name: string } | null;
  projectCandidates: { id: string; name: string }[];
};

/** `projectId` と `projectScope` から AI に渡す案件を決める。範囲の外なら null（`project_not_found`） */
async function planProjects(db: Db, input: CreateReplyDraftInput, context: ReplyContext): Promise<ProjectPlan | null> {
  const contactProjects = context.kind === "matched" ? context.candidates.projects : [];
  // 選び直したあとも、ほかの候補に戻せるよう照合した相手の案件をすべて返す
  const contactCandidates = contactProjects.map(({ id, name }) => ({ id, name }));

  if (input.projectId === undefined) {
    return { projects: contactProjects, selectedClient: null, projectCandidates: contactCandidates };
  }

  if ((input.projectScope ?? "contact") === "contact") {
    const selected = contactProjects.find((project) => project.id === input.projectId);
    if (!selected) return null;
    return { projects: [selected], selectedClient: null, projectCandidates: contactCandidates };
  }

  // 「既存の案件を選ぶ」: 組織の案件ならどれでもよい
  const found = await loadOrganizationProject(db, input.organizationId, input.projectId);
  if (!found) return null;
  const { client, ...project } = found;
  const inContactProjects = contactProjects.some((candidate) => candidate.id === project.id);
  return {
    projects: [project],
    selectedClient: client,
    projectCandidates: inContactProjects ? contactCandidates : [{ id: project.id, name: project.name }],
  };
}

/** この返信で追加した資料の記録。`cited` は返信案で引用されたか */
function toAttachmentRecords(
  attachments: readonly AttachmentInput[],
  numberedSources: readonly NumberedSource[],
): NonNullable<ReplyDraftRecord["attachments"]> {
  return attachments.map((attachment, index) => ({
    position: index + 1,
    method: attachment.method,
    kind: attachment.kind,
    name: attachment.name,
    body: attachment.body,
    fileFormat: attachment.fileFormat ?? null,
    fileSize: attachment.fileSize ?? null,
    pageOffsets: attachment.pageOffsets,
    cited: numberedSources.some((source) => source.attachment?.position === index + 1),
  }));
}

/** 相手が未登録のとき、AI が推測した相手。読み取れない値は null（「不明」） */
function inferredParty(output: ModelOutput) {
  return {
    clientName: output.inferredContact?.clientName?.trim() || null,
    contactName: output.inferredContact?.contactName?.trim() || null,
    contactTitle: output.inferredContact?.contactTitle?.trim() || null,
  };
}

/**
 * 照合 → 生成 → 検証 → 記録 の順に呼ぶ。認可は呼び出し側（Server Action）で済ませておく。
 * 照合した相手に当てはまる案件がなければ仮の案件で作る（docs/designdoc/provisional-reply.md）。
 * 仮の案件・推測した相手は `client`・`contact`・`project` のテーブルに作らない
 */
export async function createReplyDraft(
  deps: CreateReplyDraftDeps,
  input: CreateReplyDraftInput,
): Promise<CreateReplyDraftOutcome> {
  const context = await loadReplyContext(deps.db, input.organizationId, input.targetText);
  const party = registeredParty(context);

  const plan = await planProjects(deps.db, input, context);
  if (!plan) return { ok: false, reason: "project_not_found" };

  if (totalSourceLength(plan.projects) > SOURCES_TOTAL_MAX_LENGTH) return { ok: false, reason: "sources_too_large" };

  // 案件を選び直したとき（projectId があるとき）は仮の案件を許さない
  const allowProvisional = input.projectId === undefined;
  // 追加した資料は入力で受け取ったものだけを使い、DB からは読まない（docs/designdoc/reply-attachments.md の「AI」）
  const attachments = input.attachments ?? [];
  const checked = await generateCheckedDraft(deps.generator, {
    targetText: input.targetText,
    instruction: input.instruction,
    // 相手が未登録で既存の案件を選んだときは、クライアントだけ選んだ案件のもの（相手は AI が推測する）
    client: party ? { name: party.client.name } : plan.selectedClient && { name: plan.selectedClient.name },
    contact: party ? { name: party.contact.name, title: party.contact.title } : null,
    projects: plan.projects,
    allowProvisional,
    attachments: toAttachmentSources(attachments),
  });
  if (!checked.ok) {
    // 失敗の内訳は DB に記録せず、サーバーのログにだけ出す（返信対象などの本文は出さない）
    console.warn("reply draft generation failed", { cause: checked.cause });
    // 利用状況の「生成の失敗数」のため 1 行記録する（docs/designdoc/admin-console.md の「データ」）。
    // 記録に失敗しても返信の画面には影響させない
    try {
      await recordReplyDraftFailure(deps.db, {
        organizationId: input.organizationId,
        userId: input.userId,
        reason: "generation_failed",
      });
    } catch (error) {
      console.warn("reply draft failure record failed", { error });
    }
    return { ok: false, reason: "generation_failed" };
  }

  const inferred = party ? null : inferredParty(checked.output);
  const contactView: ReplyDraftView["contact"] = party
    ? { name: party.contact.name, title: party.contact.title, status: "registered" }
    : { name: inferred?.contactName ?? null, title: inferred?.contactTitle ?? null, status: "inferred" };
  const contactRecord = {
    contactId: party?.contact.id ?? null,
    contactName: contactView.name,
    contactTitle: contactView.title,
    contactInferred: party === null,
  };

  if (checked.matchStatus === "provisional") {
    const provisional = checked.output.provisional;
    if (!provisional) throw new Error("validated provisional output has no provisional");
    const numbered = numberProvisionalCitations(
      checked.output,
      buildProvisionalSources(input.targetText, input.instruction),
    );
    const plainText = toPlainText(numbered.segments);
    const client: ReplyDraftView["client"] = party
      ? { name: party.client.name, status: "registered" }
      : { name: inferred?.clientName ?? null, status: "inferred" };
    const projectName = provisional.projectName.trim();
    const projectSummary = provisional.projectSummary.trim();
    const pendingItems = provisional.pending.map((item) => item.trim()).filter((item) => item !== "");

    const { id } = await saveReplyDraft(deps.db, {
      organizationId: input.organizationId,
      userId: input.userId,
      matchStatus: "provisional",
      ...contactRecord,
      projectId: null,
      clientName: client.name,
      projectName,
      projectSummary,
      targetText: input.targetText,
      instruction: input.instruction,
      segments: numbered.segments,
      generatedText: plainText,
      knownItems: numbered.known,
      pendingItems,
      sources: numbered.sources,
      // 仮の案件では追加した資料を引用できない（引用は返信対象と指示だけ）ので、すべて cited: false
      attachments: toAttachmentRecords(attachments, []),
      model: checked.model,
    });

    return {
      ok: true,
      draft: {
        id,
        matchStatus: "provisional",
        client,
        contact: contactView,
        project: { id: null, name: projectName, summary: projectSummary },
        projectCandidates: [],
        provisional: { known: numbered.known, pending: pendingItems },
        projectChoices: await loadProjectChoices(deps.db, input.organizationId),
        sources: numbered.sources.map(({ ref, origin, kind, name, quote }) => ({ ref, origin, kind, name, quote })),
        segments: numbered.segments,
        plainText,
      },
    };
  }

  const { project } = checked;
  const numbered = numberCitations(checked.output, project.sources);
  const numberedSources = markAttachmentSources(numbered.sources, attachments);
  const plainText = toPlainText(numbered.segments);
  // 相手が未登録で既存の案件を選んだときは、選んだ案件のクライアント（登録済み）
  const clientName = party?.client.name ?? plan.selectedClient?.name ?? null;

  const { id } = await saveReplyDraft(deps.db, {
    organizationId: input.organizationId,
    userId: input.userId,
    matchStatus: "matched",
    ...contactRecord,
    projectId: project.id,
    clientName,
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
    attachments: toAttachmentRecords(attachments, numberedSources),
    model: checked.model,
  });

  return {
    ok: true,
    draft: {
      id,
      matchStatus: "matched",
      client: { name: clientName, status: "registered" },
      contact: contactView,
      project: { id: project.id, name: project.name, summary: project.summary },
      projectCandidates: plan.projectCandidates,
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
      projectScope: parsed.data.projectScope,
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
