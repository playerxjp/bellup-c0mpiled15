// biome-ignore-all lint/correctness/noUnusedFunctionParameters: シグネチャだけを決めた段階。実装するときにこの行を消す
import type { CandidateProject } from "./types";

// 実装は #34。

/** AI に渡す材料 */
export type ReplyPromptInput = {
  /** 返信対象（前後の空白を除いたもの） */
  targetText: string;
  /** 返信の指示（空文字あり） */
  instruction: string;
  client: { name: string };
  contact: { name: string; title: string | null };
  /** 候補の案件と資料。1 件なら AI はそれを選ぶ */
  projects: CandidateProject[];
};

export type ReplyPrompt = {
  system: string;
  user: string;
};

/** 返信対象・指示・相手と案件・資料（種類・名前・本文と sourceId）からプロンプトを組み立てる */
export function buildReplyPrompt(input: ReplyPromptInput): ReplyPrompt {
  throw new Error("not implemented");
}
