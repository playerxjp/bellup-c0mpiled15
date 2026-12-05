import { APIConnectionTimeoutError, APIError, OpenAIError } from "openai";
import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import {
  createOpenAIReplyGenerator,
  OPENAI_DEFAULT_MODEL,
  OPENAI_FORMAT_NAME,
  OPENAI_MAX_OUTPUT_TOKENS,
  OPENAI_TIMEOUT_MS,
  type OpenAIReplyClient,
  resolveOpenAIModel,
} from "./openai";
import { buildReplyPrompt, type ReplyPromptInput } from "./prompt";
import type { ModelOutput } from "./schema";

const INPUT: ReplyPromptInput = {
  targetText: "佐藤 一郎 <sato@b-sha.example>\n提供開始日を教えてください。",
  instruction: "",
  client: { name: "B社" },
  contact: { name: "佐藤 一郎", title: null },
  projects: [
    {
      id: "prj_pilot",
      name: "B社・パイロット導入",
      summary: "B社チームへの自社SaaSの試験導入",
      sources: [{ id: "src_chat", kind: "internal_chat", name: "社内Slack", body: "12/14にB社へ提供予定。" }],
    },
  ],
};

const OUTPUT: ModelOutput = {
  projectId: "prj_pilot",
  citations: [{ id: "c1", sourceId: "src_chat", quote: "12/14にB社へ提供予定" }],
  segments: [{ text: "提供開始日は12月14日です。", citationIds: ["c1"] }],
  provisional: null,
  inferredContact: null,
};

const MODEL = "gpt-test-model";

function fakeClient(parse: (...args: unknown[]) => Promise<unknown>) {
  const spy = vi.fn(parse);
  const client = { responses: { parse: spy } } as unknown as OpenAIReplyClient;
  return { client, parse: spy };
}

function parsedResponse(overrides: Record<string, unknown> = {}) {
  return {
    model: `${MODEL}-2026-12-01`,
    status: "completed",
    incomplete_details: null,
    output: [{ type: "message", role: "assistant", content: [{ type: "output_text", text: JSON.stringify(OUTPUT) }] }],
    output_parsed: OUTPUT,
    ...overrides,
  };
}

describe("resolveOpenAIModel", () => {
  it("OPENAI_MODEL が未設定・空なら gpt-6.2-sol、あればその値", () => {
    expect(OPENAI_DEFAULT_MODEL).toBe("gpt-6.2-sol");
    expect(resolveOpenAIModel(undefined)).toBe("gpt-6.2-sol");
    expect(resolveOpenAIModel("  ")).toBe("gpt-6.2-sol");
    expect(resolveOpenAIModel(" gpt-6.2-astra ")).toBe("gpt-6.2-astra");
  });
});

describe("createOpenAIReplyGenerator", () => {
  it("モデル・timeout 30_000・maxRetries 0 で responses.parse に zod の text format を渡し、応答したモデル名を返す", async () => {
    const { client, parse } = fakeClient(async () => parsedResponse());
    const result = await createOpenAIReplyGenerator(() => client, MODEL).generate(INPUT);

    // 記録の model には実際に応答したモデル名を入れる
    expect(result).toEqual({ ok: true, output: OUTPUT, model: `${MODEL}-2026-12-01` });
    expect(parse).toHaveBeenCalledTimes(1);
    const [params, options] = parse.mock.calls[0] as [Record<string, unknown>, Record<string, unknown>];
    const prompt = buildReplyPrompt(INPUT);
    expect(params).toMatchObject({
      model: MODEL,
      max_output_tokens: OPENAI_MAX_OUTPUT_TOKENS,
      input: [
        { role: "developer", content: prompt.system },
        { role: "user", content: prompt.user },
      ],
      text: { format: { type: "json_schema", name: OPENAI_FORMAT_NAME, strict: true } },
    });
    expect(options).toEqual({ timeout: 30_000, maxRetries: 0 });
    expect(OPENAI_TIMEOUT_MS).toBe(30_000);

    // 渡した text format は modelOutputSchema（zod）から作った strict な JSON Schema で、応答を zod で解釈する
    const format = (params.text as { format: { schema: Record<string, unknown>; $parseRaw(text: string): unknown } })
      .format;
    expect(format.schema).toMatchObject({
      type: "object",
      required: ["projectId", "citations", "segments", "provisional", "inferredContact"],
      additionalProperties: false,
    });
    expect(format.$parseRaw(JSON.stringify(OUTPUT))).toEqual(OUTPUT);
    expect(() => format.$parseRaw(JSON.stringify({ projectId: "x" }))).toThrow();
  });

  it("送るプロンプトに、返信対象から決めた <language> が入る（docs/designdoc/demo-english.md の「AI」）", async () => {
    async function sentUser(targetText: string): Promise<string> {
      const { client, parse } = fakeClient(async () => parsedResponse());
      await createOpenAIReplyGenerator(() => client, MODEL).generate({ ...INPUT, targetText });
      const [params] = parse.mock.calls[0] as [{ input: { role: string; content: string }[] }];
      expect(params.input[0]?.content).toContain("<language> の言語で書く");
      return params.input[1]?.content ?? "";
    }
    expect(await sentUser(INPUT.targetText)).toContain("<language>ja</language>");
    expect(
      await sentUser("From: Emily Carter <emily.carter@company-b.example>\nHi, when will the pilot start?"),
    ).toContain("<language>en</language>");
  });

  it.each([
    ["タイムアウト", new APIConnectionTimeoutError(), "timeout"],
    ["API の失敗（5xx）", new APIError(500, undefined, "boom", undefined), "api_error"],
    ["API の失敗（429）", new APIError(429, undefined, "rate limited", undefined), "api_error"],
    ["API キーがない", new OpenAIError("Missing credentials."), "api_error"],
    [
      "出力が JSON でない",
      new SyntaxError("Error reading response: invalid structured output JSON."),
      "invalid_output",
    ],
    ["出力がスキーマに合わない", new z.ZodError([]), "invalid_output"],
  ])("%s は例外でなく ok: false で返す", async (_label, error, reason) => {
    const { client } = fakeClient(async () => {
      throw error;
    });
    expect(await createOpenAIReplyGenerator(() => client, MODEL).generate(INPUT)).toEqual({ ok: false, reason });
  });

  it("スキーマに合わない応答は SDK の parse が投げる ZodError として invalid_output になる", async () => {
    const { client } = fakeClient(async (...args) => {
      const [params] = args as [{ text: { format: { $parseRaw(text: string): unknown } } }];
      params.text.format.$parseRaw(JSON.stringify({ projectId: 1 }));
      return parsedResponse();
    });
    expect(await createOpenAIReplyGenerator(() => client, MODEL).generate(INPUT)).toEqual({
      ok: false,
      reason: "invalid_output",
    });
  });

  it("クライアントを作れないときも ok: false で返す", async () => {
    const generator = createOpenAIReplyGenerator(() => {
      throw new OpenAIError("Missing credentials.");
    }, MODEL);
    expect(await generator.generate(INPUT)).toEqual({ ok: false, reason: "api_error" });
  });

  it("拒否（content の type: refusal）と content_filter による打ち切りは refusal", async () => {
    for (const overrides of [
      {
        output: [{ type: "message", role: "assistant", content: [{ type: "refusal", refusal: "I can't help" }] }],
        output_parsed: null,
      },
      { status: "incomplete", incomplete_details: { reason: "content_filter" }, output_parsed: null },
    ]) {
      const { client } = fakeClient(async () => parsedResponse(overrides));
      expect(await createOpenAIReplyGenerator(() => client, MODEL).generate(INPUT)).toEqual({
        ok: false,
        reason: "refusal",
      });
    }
  });

  it("打ち切られた応答（max_output_tokens）や解釈できない応答は invalid_output", async () => {
    for (const overrides of [
      { status: "incomplete", incomplete_details: { reason: "max_output_tokens" } },
      { output_parsed: null },
    ]) {
      const { client } = fakeClient(async () => parsedResponse(overrides));
      expect(await createOpenAIReplyGenerator(() => client, MODEL).generate(INPUT)).toEqual({
        ok: false,
        reason: "invalid_output",
      });
    }
  });

  it("SDK 以外の想定外の例外はそのまま投げる", async () => {
    const { client } = fakeClient(async () => {
      throw new TypeError("bug");
    });
    await expect(createOpenAIReplyGenerator(() => client, MODEL).generate(INPUT)).rejects.toThrow("bug");
  });
});
