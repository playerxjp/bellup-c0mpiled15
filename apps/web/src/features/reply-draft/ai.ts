import Anthropic, { AnthropicError, APIConnectionTimeoutError, APIError } from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { type ModelOutputInvalidReason, validateModelOutput } from "./citations";
import { buildReplyPrompt, type ReplyPromptInput } from "./prompt";
import { type ModelOutput, modelOutputSchema } from "./schema";
import { createStubOutput, STUB_MODEL } from "./stub";
import type { CandidateProject, ReplyGeneration, ReplyGenerationFailure } from "./types";

// Claude API で返信案を作る（docs/designdoc/reply-draft.md の「AI」）。
// structured outputs（`messages.parse` と `zodOutputFormat(modelOutputSchema)`）で文ごとの根拠と引用を返させる。
// server-side fallback（refusal 時に別のモデルで作り直す）は使わない。beta の API でしか渡せず、
// 作り直しの分だけ 30 秒を超えやすいため。拒否は生成の失敗として扱う。

export const REPLY_MODEL = "claude-opus-5-5";
export const REPLY_EFFORT = "medium";
/** SDK の `timeout`。`maxRetries: 0` で再試行しない */
export const REPLY_TIMEOUT_MS = 30_000;
/** 返信案は短いが、思考の分も含めて打ち切られない量にする（非ストリーミングで SDK が許す範囲） */
export const REPLY_MAX_TOKENS = 16_000;

export type ReplyGenerator = {
  /** 失敗（タイムアウト・API の失敗・拒否・出力の形の違い）は例外ではなく `ok: false` で返す */
  generate(input: ReplyPromptInput): Promise<ReplyGeneration>;
};

/** `createClaudeReplyGenerator` が使うクライアントの部分。Vitest では偽のものを渡す */
export type ReplyClient = Pick<Anthropic, "messages">;

/** `useStub` が true なら `stub.ts` の固定の応答、false なら Claude API を使う */
export function createReplyGenerator({ useStub }: { useStub: boolean }): ReplyGenerator {
  if (useStub) return createStubReplyGenerator();
  let client: ReplyClient | undefined;
  // API キーがない環境（Preview など）でも、生成するまでは例外にしない
  return createClaudeReplyGenerator(() => {
    client ??= new Anthropic({ timeout: REPLY_TIMEOUT_MS, maxRetries: 0 });
    return client;
  });
}

export function createStubReplyGenerator(): ReplyGenerator {
  return {
    async generate(input) {
      const output = createStubOutput(input);
      if (!output) return { ok: false, reason: "api_error" };
      return { ok: true, output, model: STUB_MODEL };
    },
  };
}

/** Claude API を呼ぶ生成。`getClient` はクライアントを返す（作れなければ例外を投げてよい） */
export function createClaudeReplyGenerator(getClient: () => ReplyClient): ReplyGenerator {
  return {
    async generate(input) {
      const prompt = buildReplyPrompt(input);
      try {
        const response = await getClient().messages.parse(
          {
            model: REPLY_MODEL,
            max_tokens: REPLY_MAX_TOKENS,
            system: prompt.system,
            messages: [{ role: "user", content: prompt.user }],
            output_config: { effort: REPLY_EFFORT, format: zodOutputFormat(modelOutputSchema) },
          },
          { timeout: REPLY_TIMEOUT_MS, maxRetries: 0 },
        );
        if (response.stop_reason === "refusal") return { ok: false, reason: "refusal" };
        if (response.stop_reason !== "end_turn" || !response.parsed_output) {
          return { ok: false, reason: "invalid_output" };
        }
        return { ok: true, output: response.parsed_output, model: response.model };
      } catch (error) {
        const reason = toFailureReason(error);
        if (!reason) throw error;
        return { ok: false, reason };
      }
    },
  };
}

function toFailureReason(error: unknown): ReplyGenerationFailure | null {
  // APIConnectionTimeoutError は APIError の一種なので先に調べる
  if (error instanceof APIConnectionTimeoutError) return "timeout";
  if (error instanceof APIError) return "api_error";
  // 構造化出力の JSON・スキーマに合わない応答（`Failed to parse structured output`）
  if (error instanceof AnthropicError && error.message.startsWith("Failed to parse structured output")) {
    return "invalid_output";
  }
  // API キーがないなど、クライアントを作れない・リクエストを送れない
  if (error instanceof AnthropicError) return "api_error";
  return null;
}

export type CheckedReply =
  | { ok: true; output: ModelOutput; model: string; project: CandidateProject }
  | {
      ok: false;
      reason: "generation_failed";
      /** 記録・ログのための内訳。利用者には見せない */
      cause: ReplyGenerationFailure | ModelOutputInvalidReason;
    };

/**
 * 生成して出力を検証する。タイムアウト・API の失敗・拒否・出力の形の違い・検証の失敗は、
 * どれも `generation_failed`（「返信案を作れませんでした」）にする。
 */
export async function generateCheckedReply(generator: ReplyGenerator, input: ReplyPromptInput): Promise<CheckedReply> {
  const generation = await generator.generate(input);
  if (!generation.ok) return { ok: false, reason: "generation_failed", cause: generation.reason };
  const validation = validateModelOutput(generation.output, input.projects);
  if (!validation.ok) return { ok: false, reason: "generation_failed", cause: validation.reason };
  return { ok: true, output: generation.output, model: generation.model, project: validation.project };
}
