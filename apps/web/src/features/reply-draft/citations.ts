// biome-ignore-all lint/correctness/noUnusedFunctionParameters: シグネチャだけを決めた段階。実装するときにこの行を消す
import type { ModelOutput } from "./schema";
import type { CandidateProject, CandidateSource, NumberedSegment, NumberedSource } from "./types";

// 実装は #34。

export type ModelOutputInvalidReason =
  /** `projectId` が候補の案件にない */
  | "unknown_project"
  /** `citations[].sourceId` が選んだ案件の資料にない */
  | "unknown_source"
  /** `quote` が資料の本文の部分文字列でない（前後の空白だけ除いて完全一致） */
  | "quote_not_found"
  /** `segments[].citationIds` が `citations` にない */
  | "unknown_citation"
  /** 日付・金額のパターンを含む文に根拠がない */
  | "unsupported_fact";

export type ModelOutputValidation =
  | { ok: true; project: CandidateProject }
  | { ok: false; reason: ModelOutputInvalidReason };

/** AI の出力をサーバーで検証する。1 つでも満たさなければ生成の失敗として扱う */
export function validateModelOutput(output: ModelOutput, candidates: CandidateProject[]): ModelOutputValidation {
  throw new Error("not implemented");
}

/**
 * 返信案の中で初めて使われた順に ①②… の番号を振る。使われなかった引用は捨てる。
 * `validateModelOutput` を通った出力と、選んだ案件の資料を渡す。
 */
export function numberCitations(
  output: ModelOutput,
  sources: CandidateSource[],
): { sources: NumberedSource[]; segments: NumberedSegment[] } {
  throw new Error("not implemented");
}

/** コピーする文（番号なし）。`segments[].text` をつないだもの */
export function toPlainText(segments: readonly { text: string }[]): string {
  throw new Error("not implemented");
}
