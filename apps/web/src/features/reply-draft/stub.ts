// biome-ignore-all lint/correctness/noUnusedFunctionParameters: シグネチャだけを決めた段階。実装するときにこの行を消す
import type { ReplyPromptInput } from "./prompt";
import type { ModelOutput } from "./schema";

// テストで AI の代わりに返す固定の応答。実装は #34。

/** スタブを使うかを決める Cookie の名前。値が "1" のとき */
export const AI_STUB_COOKIE = "bellup_ai_stub";
/** スタブが応答したときの `model` */
export const STUB_MODEL = "stub";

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
  throw new Error("not implemented");
}

/**
 * 指示の文で応答を選ぶ。渡された資料の本文から引用を作る。
 * - 「開始日と研修の条件を短く伝えて」→ B社の例（12月14日と初回トレーニング1回、根拠 ①②）
 * - 「日程は確認中と伝えて」→ 日付のない応答
 * - 「__fail__」→ 失敗（null）
 */
export function createStubOutput(input: ReplyPromptInput): ModelOutput | null {
  throw new Error("not implemented");
}
