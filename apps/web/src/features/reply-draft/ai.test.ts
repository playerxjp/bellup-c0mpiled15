import { AnthropicError, APIConnectionTimeoutError, APIError } from "@anthropic-ai/sdk";
import { describe, expect, it, vi } from "vitest";
import {
  createClaudeReplyGenerator,
  createProviderReplyGenerator,
  createReplyGenerator,
  generateCheckedDraft,
  generateCheckedReply,
  REPLY_EFFORT,
  REPLY_MODEL,
  REPLY_TIMEOUT_MS,
  type ReplyClient,
  type ReplyGenerator,
  resolveAiProvider,
} from "./ai";
import { numberCitations, toPlainText } from "./citations";
import type { OpenAIReplyClient } from "./openai";
import { buildReplyPrompt, type ReplyPromptInput } from "./prompt";
import type { ModelOutput } from "./schema";
import { STUB_MODEL, shouldUseAiStub } from "./stub";

// シードの B社の例と同じ文言（apps/web/prisma/seed.ts）
const INPUT: ReplyPromptInput = {
  targetText: "佐藤 一郎 <sato@b-sha.example>\n提供開始日と、トレーニングが含まれるか教えてください。",
  instruction: "開始日と研修の条件を短く伝えて",
  client: { name: "B社" },
  contact: { name: "佐藤 一郎", title: "情報システム担当者" },
  projects: [
    {
      id: "prj_pilot",
      name: "B社・パイロット導入",
      summary: "B社チームへの自社SaaSの試験導入",
      sources: [
        {
          id: "src_chat",
          kind: "internal_chat",
          name: "社内Slack・B社パイロット",
          body: "山本: B社パイロットの環境準備、順調です。\n山本: 12/10は社内検証、12/14にB社へ提供予定。\n鈴木: 了解です。",
        },
        {
          id: "src_contract",
          kind: "contract",
          name: "締結済み契約書・B社パイロット",
          body: "第3条（料金）本パイロットの料金は月額100,000円（税別）とする。\n第4条（支援）本パイロットには、初回トレーニング1回を含む。追加のトレーニングは別途見積もりとする。",
        },
      ],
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

function fakeClient(parse: (...args: unknown[]) => Promise<unknown>) {
  const spy = vi.fn(parse);
  const client = { messages: { parse: spy } } as unknown as ReplyClient;
  return { client, parse: spy };
}

function parsedMessage(overrides: Record<string, unknown> = {}) {
  return {
    model: REPLY_MODEL,
    stop_reason: "end_turn",
    content: [{ type: "text", text: JSON.stringify(OUTPUT) }],
    parsed_output: OUTPUT,
    ...overrides,
  };
}

describe("createClaudeReplyGenerator", () => {
  it("claude-opus-5-5・effort medium・timeout 30_000・maxRetries 0 で messages.parse に zod の出力形式を渡す", async () => {
    const { client, parse } = fakeClient(async () => parsedMessage());
    const result = await createClaudeReplyGenerator(() => client).generate(INPUT);

    expect(result).toEqual({ ok: true, output: OUTPUT, model: REPLY_MODEL });
    expect(parse).toHaveBeenCalledTimes(1);
    const [params, options] = parse.mock.calls[0] as [Record<string, unknown>, Record<string, unknown>];
    const prompt = buildReplyPrompt(INPUT);
    expect(params).toMatchObject({
      model: "claude-opus-5-5",
      system: prompt.system,
      messages: [{ role: "user", content: prompt.user }],
      output_config: { effort: "medium", format: { type: "json_schema" } },
    });
    expect(params).not.toHaveProperty("thinking");
    expect(options).toEqual({ timeout: 30_000, maxRetries: 0 });
    expect([REPLY_MODEL, REPLY_EFFORT, REPLY_TIMEOUT_MS]).toEqual(["claude-opus-5-5", "medium", 30_000]);

    // 渡した出力形式は modelOutputSchema（zod）で応答を解釈する
    const format = (params.output_config as { format: { parse(text: string): unknown } }).format;
    expect(format.parse(JSON.stringify(OUTPUT))).toEqual(OUTPUT);
    expect(() => format.parse(JSON.stringify({ projectId: "x" }))).toThrow();
  });

  it("送るプロンプトに、返信対象から決めた <language> が入る（docs/designdoc/demo-english.md の「AI」）", async () => {
    async function sentUser(targetText: string): Promise<string> {
      const { client, parse } = fakeClient(async () => parsedMessage());
      await createClaudeReplyGenerator(() => client).generate({ ...INPUT, targetText });
      const [params] = parse.mock.calls[0] as [{ system: string; messages: { content: string }[] }];
      expect(params.system).toContain("<language> の言語で書く");
      return params.messages[0]?.content ?? "";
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
    ["API キーがない", new AnthropicError("Could not resolve authentication method"), "api_error"],
    ["出力がスキーマに合わない", new AnthropicError("Failed to parse structured output: ZodError"), "invalid_output"],
  ])("%s は例外でなく ok: false で返す", async (_label, error, reason) => {
    const { client } = fakeClient(async () => {
      throw error;
    });
    expect(await createClaudeReplyGenerator(() => client).generate(INPUT)).toEqual({ ok: false, reason });
  });

  it("クライアントを作れないときも ok: false で返す", async () => {
    const generator = createClaudeReplyGenerator(() => {
      throw new AnthropicError("missing credentials");
    });
    expect(await generator.generate(INPUT)).toEqual({ ok: false, reason: "api_error" });
  });

  it("拒否（stop_reason: refusal）は refusal", async () => {
    const { client } = fakeClient(async () => parsedMessage({ stop_reason: "refusal", parsed_output: null }));
    expect(await createClaudeReplyGenerator(() => client).generate(INPUT)).toEqual({ ok: false, reason: "refusal" });
  });

  it("打ち切られた応答（max_tokens）や解釈できない応答は invalid_output", async () => {
    for (const overrides of [{ stop_reason: "max_tokens" }, { parsed_output: null }]) {
      const { client } = fakeClient(async () => parsedMessage(overrides));
      expect(await createClaudeReplyGenerator(() => client).generate(INPUT)).toEqual({
        ok: false,
        reason: "invalid_output",
      });
    }
  });

  it("SDK 以外の想定外の例外はそのまま投げる", async () => {
    const { client } = fakeClient(async () => {
      throw new TypeError("bug");
    });
    await expect(createClaudeReplyGenerator(() => client).generate(INPUT)).rejects.toThrow("bug");
  });
});

describe("AI_PROVIDER による切り替え", () => {
  function fakeClients() {
    const openaiParse = vi.fn(async () => ({
      model: "gpt-6.2-sol-2026-12-01",
      status: "completed",
      incomplete_details: null,
      output: [],
      output_parsed: OUTPUT,
    }));
    const anthropicParse = vi.fn(async () => parsedMessage());
    const clients = {
      openai: () => ({ responses: { parse: openaiParse } }) as unknown as OpenAIReplyClient,
      anthropic: () => ({ messages: { parse: anthropicParse } }) as unknown as ReplyClient,
    };
    return { clients, openaiParse, anthropicParse };
  }

  it("resolveAiProvider: 未設定・空は openai、openai・anthropic はそのまま、それ以外は null（設定の誤り）", () => {
    expect(resolveAiProvider(undefined)).toBe("openai");
    expect(resolveAiProvider("")).toBe("openai");
    expect(resolveAiProvider("openai")).toBe("openai");
    expect(resolveAiProvider("anthropic")).toBe("anthropic");
    expect(resolveAiProvider("claude")).toBeNull();
    expect(resolveAiProvider("OpenAI")).toBeNull();
  });

  it("AI_PROVIDER 未設定なら OpenAI（既定のモデル gpt-6.2-sol）を使い、Claude は呼ばない", async () => {
    const { clients, openaiParse, anthropicParse } = fakeClients();
    const result = await createProviderReplyGenerator({}, clients).generate(INPUT);
    expect(result).toEqual({ ok: true, output: OUTPUT, model: "gpt-6.2-sol-2026-12-01" });
    expect(openaiParse).toHaveBeenCalledTimes(1);
    expect((openaiParse.mock.calls[0] as unknown[])[0]).toMatchObject({ model: "gpt-6.2-sol" });
    expect(anthropicParse).not.toHaveBeenCalled();
  });

  it("AI_PROVIDER=openai と OPENAI_MODEL でモデルを変えられる", async () => {
    const { clients, openaiParse } = fakeClients();
    await createProviderReplyGenerator({ AI_PROVIDER: "openai", OPENAI_MODEL: "gpt-6.2-astra" }, clients).generate(
      INPUT,
    );
    expect((openaiParse.mock.calls[0] as unknown[])[0]).toMatchObject({ model: "gpt-6.2-astra" });
  });

  it("AI_PROVIDER=anthropic なら Claude（claude-opus-5-5）を使い、OpenAI は呼ばない", async () => {
    const { clients, openaiParse, anthropicParse } = fakeClients();
    const result = await createProviderReplyGenerator({ AI_PROVIDER: "anthropic" }, clients).generate(INPUT);
    expect(result).toEqual({ ok: true, output: OUTPUT, model: REPLY_MODEL });
    expect(anthropicParse).toHaveBeenCalledTimes(1);
    expect(openaiParse).not.toHaveBeenCalled();
  });

  it("それ以外の値は作るときは例外にせず、生成時に api_error で失敗する。どちらの API も呼ばない", async () => {
    const { clients, openaiParse, anthropicParse } = fakeClients();
    const generator = createProviderReplyGenerator({ AI_PROVIDER: "gemini" }, clients);
    expect(await generator.generate(INPUT)).toEqual({ ok: false, reason: "api_error" });
    expect(openaiParse).not.toHaveBeenCalled();
    expect(anthropicParse).not.toHaveBeenCalled();
  });

  it("createReplyGenerator は API キーがなくても作れて、生成時に api_error で返す", async () => {
    for (const provider of ["openai", "anthropic", "unknown"]) {
      vi.stubEnv("AI_PROVIDER", provider);
      vi.stubEnv("OPENAI_API_KEY", "");
      vi.stubEnv("ANTHROPIC_API_KEY", "");
      vi.stubEnv("ANTHROPIC_AUTH_TOKEN", "");
      try {
        const generator = createReplyGenerator({ useStub: false });
        expect(await generator.generate(INPUT)).toEqual({ ok: false, reason: "api_error" });
      } finally {
        vi.unstubAllEnvs();
      }
    }
  });
});

describe("generateCheckedReply", () => {
  function generatorReturning(result: Awaited<ReturnType<ReplyGenerator["generate"]>>): ReplyGenerator {
    return { generate: async () => result };
  }

  it.each(["timeout", "api_error", "refusal", "invalid_output"] as const)(
    "生成の失敗（%s）は generation_failed",
    async (reason) => {
      expect(await generateCheckedReply(generatorReturning({ ok: false, reason }), INPUT)).toEqual({
        ok: false,
        reason: "generation_failed",
        cause: reason,
      });
    },
  );

  it("検証の失敗（根拠のない日付）は generation_failed", async () => {
    const output: ModelOutput = { ...OUTPUT, segments: [{ text: "12月14日に提供します。", citationIds: [] }] };
    expect(await generateCheckedReply(generatorReturning({ ok: true, output, model: REPLY_MODEL }), INPUT)).toEqual({
      ok: false,
      reason: "generation_failed",
      cause: "unsupported_fact",
    });
  });

  it("検証を通れば選んだ案件とともに返す", async () => {
    const result = await generateCheckedReply(generatorReturning({ ok: true, output: OUTPUT, model: "m" }), INPUT);
    expect(result).toEqual({ ok: true, output: OUTPUT, model: "m", project: INPUT.projects[0] });
  });
});

describe("generateCheckedDraft", () => {
  function generatorReturning(result: Awaited<ReturnType<ReplyGenerator["generate"]>>): ReplyGenerator {
    return { generate: async () => result };
  }

  const TOGAMI_INPUT: ReplyPromptInput = {
    targetText: "戸上\nc0mpiled-15: SanFransokyo #3に審査員として参加いただけませんか？",
    instruction: "日程を確認する。ぜひ出たいけど、ちょっと待って",
    client: { name: "c0mpiled" },
    contact: { name: "戸上", title: null },
    projects: [],
    allowProvisional: true,
  };

  const PROVISIONAL_OUTPUT: ModelOutput = {
    projectId: null,
    citations: [{ id: "c1", sourceId: "reply_target", quote: "審査員として参加いただけませんか" }],
    segments: [
      { text: "ぜひ参加したいと考えております。日程を確認のうえ改めてご連絡いたします。", citationIds: ["c1"] },
    ],
    provisional: {
      projectName: "c0mpiled-15 審査員参加",
      projectSummary: "ハッカソンの審査員としての参加",
      known: [{ text: "審査員としての参加の依頼", citationIds: ["c1"] }],
      pending: ["日程"],
    },
    inferredContact: null,
  };

  it("allowProvisional が true で projectId が null なら、validateProvisionalOutput で検証して provisional で返す", async () => {
    const result = await generateCheckedDraft(
      generatorReturning({ ok: true, output: PROVISIONAL_OUTPUT, model: "m" }),
      TOGAMI_INPUT,
    );
    expect(result).toEqual({ ok: true, matchStatus: "provisional", output: PROVISIONAL_OUTPUT, model: "m" });
  });

  it("仮の案件の検証に通らなければ generation_failed（根拠のない確定の言い方）", async () => {
    const output: ModelOutput = {
      ...PROVISIONAL_OUTPUT,
      segments: [{ text: "参加します。", citationIds: ["c1"] }],
    };
    expect(await generateCheckedDraft(generatorReturning({ ok: true, output, model: "m" }), TOGAMI_INPUT)).toEqual({
      ok: false,
      reason: "generation_failed",
      cause: "unsupported_commitment",
    });
  });

  it.each([false, undefined])(
    "allowProvisional が %s（案件を選び直したとき）なら projectId が null の出力は generation_failed",
    async (allowProvisional) => {
      const output: ModelOutput = { ...PROVISIONAL_OUTPUT };
      expect(
        await generateCheckedDraft(generatorReturning({ ok: true, output, model: "m" }), {
          ...INPUT,
          allowProvisional,
        }),
      ).toEqual({ ok: false, reason: "generation_failed", cause: "unknown_project" });
    },
  );

  it("projectId があれば #24 の検証で、選んだ案件とともに matched で返す（allowProvisional によらない）", async () => {
    for (const allowProvisional of [true, false]) {
      const result = await generateCheckedDraft(generatorReturning({ ok: true, output: OUTPUT, model: "m" }), {
        ...INPUT,
        allowProvisional,
      });
      expect(result).toEqual({
        ok: true,
        matchStatus: "matched",
        output: OUTPUT,
        model: "m",
        project: INPUT.projects[0],
      });
    }
  });

  it("生成の失敗・#24 の検証の失敗は generation_failed", async () => {
    expect(await generateCheckedDraft(generatorReturning({ ok: false, reason: "timeout" }), INPUT)).toEqual({
      ok: false,
      reason: "generation_failed",
      cause: "timeout",
    });
    const output: ModelOutput = { ...OUTPUT, segments: [{ text: "12月14日に提供します。", citationIds: [] }] };
    expect(
      await generateCheckedDraft(generatorReturning({ ok: true, output, model: "m" }), {
        ...INPUT,
        allowProvisional: true,
      }),
    ).toEqual({ ok: false, reason: "generation_failed", cause: "unsupported_fact" });
  });
});

describe("shouldUseAiStub", () => {
  it("VERCEL_ENV が production でなく、Cookie が 1 のときだけ使う", () => {
    expect(shouldUseAiStub({ vercelEnv: undefined, stubCookie: "1" })).toBe(true);
    expect(shouldUseAiStub({ vercelEnv: "development", stubCookie: "1" })).toBe(true);
    expect(shouldUseAiStub({ vercelEnv: "preview", stubCookie: "1" })).toBe(true);
    expect(shouldUseAiStub({ vercelEnv: "production", stubCookie: "1" })).toBe(false);
    expect(shouldUseAiStub({ vercelEnv: "preview", stubCookie: undefined })).toBe(false);
    expect(shouldUseAiStub({ vercelEnv: "preview", stubCookie: "0" })).toBe(false);
  });
});

describe("createReplyGenerator（スタブ）", () => {
  const stub = createReplyGenerator({ useStub: true });

  it("「開始日と研修の条件を短く伝えて」→ 12月14日と初回トレーニング1回、根拠 ①②。検証を通る", async () => {
    const result = await generateCheckedReply(stub, INPUT);
    if (!result.ok) throw new Error(`stub failed: ${result.cause}`);
    expect(result.model).toBe(STUB_MODEL);

    const numbered = numberCitations(result.output, result.project.sources);
    const text = toPlainText(numbered.segments);
    expect(text).toContain("12月14日");
    expect(text).toContain("初回トレーニング1回");
    expect(text).not.toContain("12月10日");
    expect(numbered.sources.map(({ ref, sourceId, quote }) => ({ ref, sourceId, quote }))).toEqual([
      { ref: 1, sourceId: "src_chat", quote: "12/14にB社へ提供" },
      { ref: 2, sourceId: "src_contract", quote: "初回トレーニング1回を含む" },
    ]);
  });

  it("「日程は確認中と伝えて」→ 日付のない応答。検証を通る", async () => {
    const result = await generateCheckedReply(stub, { ...INPUT, instruction: "日程は確認中と伝えて" });
    if (!result.ok) throw new Error(`stub failed: ${result.cause}`);
    const text = toPlainText(result.output.segments);
    expect(text).toContain("確認中");
    expect(text).not.toMatch(/\d+月\d+日|\d+\/\d+/);
    expect(result.output.citations).toEqual([]);
  });

  it("「__fail__」→ 失敗（generation_failed）", async () => {
    expect(await stub.generate({ ...INPUT, instruction: "__fail__" })).toEqual({ ok: false, reason: "api_error" });
    expect(await generateCheckedReply(stub, { ...INPUT, instruction: "__fail__" })).toMatchObject({
      ok: false,
      reason: "generation_failed",
    });
  });
});
