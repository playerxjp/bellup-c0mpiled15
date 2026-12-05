// biome-ignore-all lint/correctness/noUnusedFunctionParameters: シグネチャだけを決めた段階。実装するときにこの行を消す
import type { ReplyPromptInput } from "./prompt";
import type { ReplyGeneration } from "./types";

// 実装は #34。Claude API の structured outputs（`messages.parse` と `zodOutputFormat(modelOutputSchema)`）を使う。

export const REPLY_MODEL = "claude-opus-5-5";
export const REPLY_EFFORT = "medium";
/** SDK の `timeout`。`maxRetries: 0` で再試行しない */
export const REPLY_TIMEOUT_MS = 30_000;

export type ReplyGenerator = {
  /** 失敗（タイムアウト・API の失敗・拒否・出力の形の違い）は例外ではなく `ok: false` で返す */
  generate(input: ReplyPromptInput): Promise<ReplyGeneration>;
};

/** `useStub` が true なら `stub.ts` の固定の応答、false なら Claude API を使う */
export function createReplyGenerator({ useStub }: { useStub: boolean }): ReplyGenerator {
  throw new Error("not implemented");
}
