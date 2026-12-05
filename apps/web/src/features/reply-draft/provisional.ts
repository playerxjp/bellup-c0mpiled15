import type { INSTRUCTION_SOURCE_ID, ModelOutput, REPLY_TARGET_SOURCE_ID } from "./schema";
import type { NumberedSegment, NumberedSource } from "./types";

// 仮の案件の出力の検証と ①② の番号付け（docs/designdoc/provisional-reply.md の「サーバーでの検証（仮の案件）」）。
// 中身は #55 で実装する。

/** 仮の案件で引用できるもの（返信対象と、空でない指示） */
export type ProvisionalSource = {
  id: typeof REPLY_TARGET_SOURCE_ID | typeof INSTRUCTION_SOURCE_ID;
  origin: "reply_target" | "instruction";
  /** 「返信対象」「返信の指示」 */
  name: string;
  body: string;
};

export type ProvisionalOutputInvalidReason =
  /** `provisional` が null、または `projectName` が空 */
  | "missing_provisional"
  /** `citations[].sourceId` が `reply_target`・`instruction`（指示が空なら `reply_target` だけ）でない */
  | "unknown_source"
  /** `quote` が返信対象・指示の部分文字列でない（前後の空白だけ除いて完全一致） */
  | "quote_not_found"
  /** `segments[].citationIds`・`known[].citationIds` が `citations` にない */
  | "unknown_citation"
  /** `known` の項目に根拠がない */
  | "unsupported_known"
  /** 日付・金額のパターンを含む文に根拠がない */
  | "unsupported_fact"
  /** 確定の言い方を含む文が、指示の引用を根拠に持たない */
  | "unsupported_commitment";

export type ProvisionalOutputValidation = { ok: true } | { ok: false; reason: ProvisionalOutputInvalidReason };

/**
 * 確定の言い方（「参加します」`I will attend` など）。狭い一覧に保ち、取りこぼしは確認用スクリプトで見る。
 * 全角の文字は NFKC でそろえてから調べる
 */
export const COMMITMENT_PATTERNS: readonly RegExp[] = [
  /参加します/,
  /出席します/,
  /引き受けます/,
  /お引き受けします/,
  /確定します/,
  /\bI will attend\b/i,
  /\bI'll attend\b/i,
  /\bI confirm\b/i,
  /\bI will join\b/i,
  /\bI'll be there\b/i,
  /\bI accept\b/i,
];

/** 返信対象と指示を、仮の案件で引用できるソースにする。指示が空（空白だけを含む）なら返信対象だけ */
export function buildProvisionalSources(_targetText: string, _instruction: string): ProvisionalSource[] {
  throw new Error("not implemented");
}

/** `projectId` が null の出力をサーバーで検証する。1 つでも満たさなければ生成の失敗として扱う */
export function validateProvisionalOutput(
  _output: ModelOutput,
  _context: { targetText: string; instruction: string },
): ProvisionalOutputValidation {
  throw new Error("not implemented");
}

/** 確定の言い方を含み、指示の引用を根拠に持たない最初の文。なければ null */
export function findUnsupportedCommitment(
  _segments: ModelOutput["segments"],
  _citations: ModelOutput["citations"],
): ModelOutput["segments"][number] | null {
  throw new Error("not implemented");
}

/**
 * 返信案の中で初めて使われた順に、続けて「分かっていること」で初めて使われた順に ①②… の番号を振る。
 * どちらにも使われなかった引用は捨てる。`validateProvisionalOutput` を通った出力を渡す
 */
export function numberProvisionalCitations(
  _output: ModelOutput,
  _sources: ProvisionalSource[],
): { sources: NumberedSource[]; segments: NumberedSegment[]; known: NumberedSegment[] } {
  throw new Error("not implemented");
}
