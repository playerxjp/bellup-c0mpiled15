import Anthropic, { AnthropicError, APIConnectionTimeoutError, APIError } from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { withAttachmentSources } from "./attachments/sources";
import { type ModelOutputInvalidReason, validateModelOutput } from "./citations";
import { createOpenAIReplyGenerator, lazyOpenAIClient, type OpenAIReplyClient, resolveOpenAIModel } from "./openai";
import { buildReplyPrompt, type ReplyPromptInput } from "./prompt";
import { type ProvisionalOutputInvalidReason, validateProvisionalOutput } from "./provisional";
import { type ModelOutput, modelOutputSchema } from "./schema";
import { createStubOutput, STUB_MODEL } from "./stub";
import type { CandidateProject, ReplyGeneration, ReplyGenerationFailure } from "./types";

// 返信案を作る AI（docs/designdoc/reply-draft.md の「AI」）。環境変数 `AI_PROVIDER` で OpenAI API（既定、
// `openai.ts`）と Claude API（このファイル）を切り替える。以下は Claude API の説明。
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

/** 返信案を作る AI。`AI_PROVIDER` の値 */
export type AiProvider = "openai" | "anthropic";
export const DEFAULT_AI_PROVIDER: AiProvider = "openai";

/** `AI_PROVIDER` の値（未設定・空なら `openai`）。それ以外の値は設定の誤りとして `null` */
export function resolveAiProvider(value: string | undefined): AiProvider | null {
  const provider = value?.trim();
  if (!provider) return DEFAULT_AI_PROVIDER;
  return provider === "openai" || provider === "anthropic" ? provider : null;
}

/**
 * `useStub` が true なら `stub.ts` の固定の応答、false なら `AI_PROVIDER` で選んだ AI（既定は OpenAI API）を使う。
 * API キーがない環境（Preview など）や `AI_PROVIDER` の誤りでも、生成するまでは例外にしない。
 */
export function createReplyGenerator({ useStub }: { useStub: boolean }): ReplyGenerator {
  if (useStub) return createStubReplyGenerator();
  const env = { AI_PROVIDER: process.env.AI_PROVIDER, OPENAI_MODEL: process.env.OPENAI_MODEL };
  return createProviderReplyGenerator(env, {
    openai: lazyOpenAIClient(),
    anthropic: lazyClaudeClient(),
  });
}

/** `AI_PROVIDER`・`OPENAI_MODEL` に従って生成を選ぶ。Vitest では偽のクライアントを渡す */
export function createProviderReplyGenerator(
  env: { AI_PROVIDER?: string; OPENAI_MODEL?: string },
  clients: { openai: () => OpenAIReplyClient; anthropic: () => ReplyClient },
): ReplyGenerator {
  const provider = resolveAiProvider(env.AI_PROVIDER);
  switch (provider) {
    case "openai":
      return createOpenAIReplyGenerator(clients.openai, resolveOpenAIModel(env.OPENAI_MODEL));
    case "anthropic":
      return createClaudeReplyGenerator(clients.anthropic);
    case null:
      // 起動時ではなく生成時に、設定の誤りとして失敗させる
      return { generate: async () => ({ ok: false, reason: "api_error" }) };
  }
}

function lazyClaudeClient(): () => ReplyClient {
  let client: ReplyClient | undefined;
  return () => {
    client ??= new Anthropic({ timeout: REPLY_TIMEOUT_MS, maxRetries: 0 });
    return client;
  };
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

export type CheckedDraft =
  | (Extract<CheckedReply, { ok: true }> & { matchStatus: "matched" })
  | { ok: true; matchStatus: "provisional"; output: ModelOutput; model: string }
  | {
      ok: false;
      reason: "generation_failed";
      /** 記録・ログのための内訳。利用者には見せない */
      cause: ReplyGenerationFailure | ModelOutputInvalidReason | ProvisionalOutputInvalidReason;
    };

/**
 * 仮の案件（docs/designdoc/provisional-reply.md の「サーバーでの検証（仮の案件）」）を含めて生成し、検証する。
 * `allowProvisional` が true（初回の生成）で `projectId` が null なら `validateProvisionalOutput`、
 * それ以外は #24 の `validateModelOutput` で検証する。`allowProvisional` が false（案件を選び直したとき）の
 * `projectId` が null の出力は、候補の案件にないので `unknown_project` で生成の失敗になる。
 * 追加した資料（`attachments`）は、#24 の検証では候補の各案件の資料の後ろに並べる（返す `project.sources` にも並ぶ。
 * docs/designdoc/reply-attachments.md の「AI」）。仮の案件では引用できるのは返信対象と指示だけのまま。
 */
export async function generateCheckedDraft(generator: ReplyGenerator, input: ReplyPromptInput): Promise<CheckedDraft> {
  const generation = await generator.generate(input);
  if (!generation.ok) return { ok: false, reason: "generation_failed", cause: generation.reason };

  if (generation.output.projectId === null && input.allowProvisional === true) {
    const validation = validateProvisionalOutput(generation.output, {
      targetText: input.targetText,
      instruction: input.instruction,
    });
    if (!validation.ok) return { ok: false, reason: "generation_failed", cause: validation.reason };
    return { ok: true, matchStatus: "provisional", output: generation.output, model: generation.model };
  }

  const validation = validateModelOutput(
    generation.output,
    withAttachmentSources(input.projects, input.attachments ?? []),
  );
  if (!validation.ok) return { ok: false, reason: "generation_failed", cause: validation.reason };
  return {
    ok: true,
    matchStatus: "matched",
    output: generation.output,
    model: generation.model,
    project: validation.project,
  };
}
