import OpenAI, { APIConnectionTimeoutError, APIError, OpenAIError } from "openai";
import { zodTextFormat } from "openai/helpers/zod";
import { z } from "zod";
import type { ReplyGenerator } from "./ai";
import { buildReplyPrompt } from "./prompt";
import { modelOutputSchema } from "./schema";
import type { ReplyGenerationFailure } from "./types";

// OpenAI API で返信案を作る（docs/designdoc/reply-draft.md の「AI」）。
// structured outputs（Responses API の `responses.parse` と `zodTextFormat(modelOutputSchema)`）で、
// Claude と同じ形（文ごとの根拠と引用）を返させる。プロンプトは Claude と同じ `buildReplyPrompt`。
// 根拠: https://developers.openai.com/api/docs/guides/structured-outputs

/**
 * `OPENAI_MODEL` が未設定のときのモデル。依頼者の判断で `gpt-6.2-sol` にした。モデル選びの公式ガイドが
 * 「For most API workflows, start with GPT-6.2 Sol at medium reasoning effort」としている（2026-12-05 に確認）。
 * https://developers.openai.com/api/docs/guides/model-selection
 * https://developers.openai.com/api/docs/models/gpt-6.2-sol（Model ID `gpt-6.2-sol`、Supported features に structured_outputs）
 */
export const OPENAI_DEFAULT_MODEL = "gpt-6.2-sol";
/** SDK の `timeout`。`maxRetries: 0` で再試行しない（Claude と同じ） */
export const OPENAI_TIMEOUT_MS = 30_000;
/** 推論の分も含めて打ち切られない量にする（Claude の `max_tokens` と同じ値） */
export const OPENAI_MAX_OUTPUT_TOKENS = 16_000;
/** `zodTextFormat` の `name`（モデルに見える出力形式の名前） */
export const OPENAI_FORMAT_NAME = "reply_draft";

/** `createOpenAIReplyGenerator` が使うクライアントの部分。Vitest では偽のものを渡す */
export type OpenAIReplyClient = Pick<OpenAI, "responses">;

/** `OPENAI_MODEL` の値（未設定・空なら既定のモデル） */
export function resolveOpenAIModel(value: string | undefined): string {
  const model = value?.trim();
  return model ? model : OPENAI_DEFAULT_MODEL;
}

/** API キーがない環境（Preview など）でも、生成するまでは例外にしない */
export function lazyOpenAIClient(): () => OpenAIReplyClient {
  let client: OpenAIReplyClient | undefined;
  return () => {
    client ??= new OpenAI({ timeout: OPENAI_TIMEOUT_MS, maxRetries: 0 });
    return client;
  };
}

/** OpenAI API を呼ぶ生成。`getClient` はクライアントを返す（作れなければ例外を投げてよい） */
export function createOpenAIReplyGenerator(getClient: () => OpenAIReplyClient, model: string): ReplyGenerator {
  return {
    async generate(input) {
      const prompt = buildReplyPrompt(input);
      try {
        const response = await getClient().responses.parse(
          {
            model,
            max_output_tokens: OPENAI_MAX_OUTPUT_TOKENS,
            // GPT-6.2 以降は top-level の `instructions` を `input` の後ろに置くため、
            // 毎回同じ指示は最初の developer メッセージにする（https://developers.openai.com/api/docs/guides/latest-model）
            input: [
              { role: "developer", content: prompt.system },
              { role: "user", content: prompt.user },
            ],
            text: { format: zodTextFormat(modelOutputSchema, OPENAI_FORMAT_NAME) },
          },
          { timeout: OPENAI_TIMEOUT_MS, maxRetries: 0 },
        );
        // 拒否は message の content に `type: "refusal"` で返る（structured outputs の「Handle edge cases」）
        const refused = response.output.some(
          (item) => item.type === "message" && item.content.some((content) => content.type === "refusal"),
        );
        if (refused || response.incomplete_details?.reason === "content_filter")
          return { ok: false, reason: "refusal" };
        // 打ち切り（`status: "incomplete"`）や解釈できない応答
        if (response.status !== "completed" || !response.output_parsed) return { ok: false, reason: "invalid_output" };
        return { ok: true, output: response.output_parsed, model: response.model };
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
  // 構造化出力が JSON でない（SDK が SyntaxError に置き換えて投げる）・スキーマに合わない（ZodError）
  if (error instanceof SyntaxError && error.message.includes("invalid structured output JSON")) {
    return "invalid_output";
  }
  if (error instanceof z.ZodError) return "invalid_output";
  // API キーがないなど、クライアントを作れない・リクエストを送れない
  if (error instanceof OpenAIError) return "api_error";
  return null;
}
