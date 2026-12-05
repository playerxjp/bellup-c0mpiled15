import type { prisma } from "@/server/db";
import type { ModelOutput, SourceKind } from "./schema";

// 画面・Server Action・src/features/reply-draft/ の関数の間で使う型（docs/designdoc/reply-draft.md の「API」）。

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
  /** 1 件以上。案件のない相手は照合できなかったものとして扱う */
  projects: CandidateProject[];
};

// --- 引用の番号付け ---

/** ①=1、②=2… の番号を振った引用 */
export type NumberedSource = {
  ref: number;
  sourceId: string;
  kind: SourceKind;
  name: string;
  quote: string;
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

/** 画面に表示する返信案 */
export type ReplyDraftView = {
  id: string;
  client: { name: string };
  contact: { name: string; title: string | null };
  project: { id: string; name: string; summary: string };
  /** 案件の候補。2 件以上なら画面で選び直せる */
  projectCandidates: { id: string; name: string }[];
  /** この返信で参照したソース（ref の昇順） */
  sources: { ref: number; kind: SourceKind; name: string; quote: string }[];
  segments: NumberedSegment[];
  /** コピーする文（番号なし） */
  plainText: string;
};

export type GenerateReplyDraftFieldErrors = Partial<Record<"targetText" | "instruction" | "projectId", string[]>>;

/** Server Action `generateReplyDraft` の結果 */
export type GenerateReplyDraftResult =
  | { ok: true; draft: ReplyDraftView }
  | { ok: false; reason: "invalid"; fieldErrors: GenerateReplyDraftFieldErrors }
  | { ok: false; reason: "no_match" | "sources_too_large" | "generation_failed" };

export type RecordReplyCopyFieldErrors = Partial<Record<"replyDraftId" | "text" | "trigger", string[]>>;

/** Server Action `recordReplyCopy` の結果 */
export type RecordReplyCopyResult =
  | { ok: true }
  | { ok: false; reason: "invalid"; fieldErrors: RecordReplyCopyFieldErrors };
