import type { prisma } from "@/server/db";
import type { ModelOutput, ReplyDraftMatchStatus, ReplyDraftSourceOrigin, SourceKind } from "./schema";

// 画面・Server Action・src/features/reply-draft/ の関数の間で使う型（docs/designdoc/reply-draft.md の「API」、
// 仮の案件は docs/designdoc/provisional-reply.md の「型と関数」）。

/** DB を使う関数が受け取る Prisma Client。Vitest では偽の DB を渡す */
export type Db = typeof prisma;

// --- 照合と生成に渡す候補 ---

export type CandidateSource = {
  id: string;
  kind: SourceKind;
  name: string;
  body: string;
};

export type CandidateProject = {
  id: string;
  name: string;
  summary: string;
  sources: CandidateSource[];
};

/** 返信対象から照合した相手と、その相手の案件（候補）。同じ組織のものだけ */
export type MatchCandidates = {
  client: { id: string; name: string };
  contact: { id: string; name: string; title: string | null };
  /** 1 件以上 */
  projects: CandidateProject[];
};

/** 返信対象から照合した結果 */
export type ReplyContext =
  /** 相手が一致し、案件が 1 件以上 */
  | { kind: "matched"; candidates: MatchCandidates }
  /** 相手が一致し、案件が 0 件 */
  | {
      kind: "contact_only";
      client: { id: string; name: string };
      contact: { id: string; name: string; title: string | null };
    }
  /** 相手が一致しない */
  | { kind: "unknown" };

/** 「既存の案件を選ぶ」の候補（組織のすべての案件） */
export type ProjectChoice = {
  id: string;
  name: string;
  clientName: string;
};

// --- 引用の番号付け ---

/** ①=1、②=2… の番号を振った引用 */
export type NumberedSource = {
  ref: number;
  /** 登録済みの資料か、返信対象・指示か */
  origin: ReplyDraftSourceOrigin;
  /** 資料の id、または `REPLY_TARGET_SOURCE_ID`・`INSTRUCTION_SOURCE_ID` */
  sourceId: string;
  /** `origin` が `source` のときだけ値がある */
  kind: SourceKind | null;
  name: string;
  quote: string;
  /**
   * 追加した資料からの引用のときだけ（`markAttachmentSources` が付ける）。`position` は追加した順（`attachment:N` の N）、
   * `page` は PDF のときだけ値がある
   */
  attachment?: { position: number; page: number | null };
};

/** 返信案の文と、その文が参照する番号 */
export type NumberedSegment = {
  text: string;
  refs: number[];
};

// --- AI の生成 ---

export type ReplyGenerationFailure = "timeout" | "api_error" | "refusal" | "invalid_output";

export type ReplyGeneration =
  | { ok: true; output: ModelOutput /** 応答したモデル（スタブは "stub"） */; model: string }
  | { ok: false; reason: ReplyGenerationFailure };

// --- 画面と Server Action の間 ---

/** 相手・クライアントの値が登録済みか、AI の推測か */
export type ReplyPartyStatus = "registered" | "inferred";

/** 画面に表示する返信案 */
export type ReplyDraftView = {
  id: string;
  /** 登録済みの案件で作ったか、仮の案件で作ったか */
  matchStatus: ReplyDraftMatchStatus;
  /** `name` が null = 推測できなかった（「不明」） */
  client: { name: string | null; status: ReplyPartyStatus };
  /** `name`・`title` が null = 推測できなかった（「不明」）。登録済みの `title` の null は立場なし */
  contact: { name: string | null; title: string | null; status: ReplyPartyStatus };
  /** 仮の案件では `id` が null で、名前・概要は AI が付けたもの */
  project: { id: string | null; name: string; summary: string };
  /** 案件の候補。2 件以上なら画面で選び直せる */
  projectCandidates: { id: string; name: string }[];
  /** 仮の案件の「分かっていること」と「確認待ち」。`matched` では null */
  provisional: { known: NumberedSegment[]; pending: string[] } | null;
  /** 「既存の案件を選ぶ」の候補。`matched` では空 */
  projectChoices: ProjectChoice[];
  /** この返信で参照したソース（ref の昇順） */
  sources: {
    ref: number;
    origin: ReplyDraftSourceOrigin;
    kind: SourceKind | null;
    name: string;
    quote: string;
    /** 追加した資料からの引用のときだけ（「この返信で追加」）。`page` は PDF のときだけ値がある */
    attachment?: { page: number | null };
  }[];
  segments: NumberedSegment[];
  /** コピーする文（番号なし） */
  plainText: string;
};

export type GenerateReplyDraftFieldErrors = Partial<
  Record<"targetText" | "instruction" | "projectId" | "projectScope" | "attachments", string[]>
>;

/** Server Action `generateReplyDraft` の結果 */
export type GenerateReplyDraftResult =
  | { ok: true; draft: ReplyDraftView }
  | { ok: false; reason: "invalid"; fieldErrors: GenerateReplyDraftFieldErrors }
  /** `no_match` は仮の案件で作るようになって返さない（型からは消さない） */
  | { ok: false; reason: "no_match" | "sources_too_large" | "generation_failed" };

export type RecordReplyCopyFieldErrors = Partial<Record<"replyDraftId" | "text" | "trigger", string[]>>;

/** Server Action `recordReplyCopy` の結果 */
export type RecordReplyCopyResult =
  | { ok: true }
  | { ok: false; reason: "invalid"; fieldErrors: RecordReplyCopyFieldErrors };
