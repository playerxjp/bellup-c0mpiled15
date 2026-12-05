// biome-ignore-all lint/correctness/noUnusedFunctionParameters: シグネチャだけを決めた段階。実装するときにこの行を消す
import type { ReplyGenerator } from "./ai";
import type { Db, ReplyDraftView } from "./types";

// 実装は #37。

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
};

export type CreateReplyDraftOutcome =
  | { ok: true; draft: ReplyDraftView }
  /** `project_not_found` は照合した相手の案件でない `projectId`。Server Action は `notFound()` を呼ぶ */
  | { ok: false; reason: "no_match" | "sources_too_large" | "generation_failed" | "project_not_found" };

/** 照合 → 生成 → 検証 → 記録 の順に呼ぶ。認可は呼び出し側（Server Action）で済ませておく */
export async function createReplyDraft(
  deps: CreateReplyDraftDeps,
  input: CreateReplyDraftInput,
): Promise<CreateReplyDraftOutcome> {
  throw new Error("not implemented");
}
