import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { describe, expect, it } from "vitest";
import { ATTACHMENT_MESSAGES } from "./attachments/schema";
import {
  generateReplyDraftInputSchema,
  INSTRUCTION_MAX_LENGTH,
  INSTRUCTION_SOURCE_ID,
  modelOutputSchema,
  REPLY_DRAFT_MESSAGES,
  REPLY_TARGET_SOURCE_ID,
  recordReplyCopyInputSchema,
  replyDraftMatchStatusSchema,
  replyDraftSourceOriginSchema,
  TARGET_TEXT_MAX_LENGTH,
} from "./schema";

function fieldErrors(input: unknown) {
  const result = generateReplyDraftInputSchema.safeParse(input);
  if (result.success) return {};
  return result.error.flatten().fieldErrors;
}

describe("generateReplyDraftInputSchema の返信対象", () => {
  it("0 文字は「返信対象を入力してください」", () => {
    expect(fieldErrors({ targetText: "", instruction: "" }).targetText).toEqual([
      REPLY_DRAFT_MESSAGES.targetTextRequired,
    ]);
  });

  it("空白だけは「返信対象を入力してください」", () => {
    expect(fieldErrors({ targetText: " \n\t　", instruction: "" }).targetText).toEqual([
      REPLY_DRAFT_MESSAGES.targetTextRequired,
    ]);
  });

  it("1 文字は通る", () => {
    expect(generateReplyDraftInputSchema.safeParse({ targetText: "a", instruction: "" }).success).toBe(true);
  });

  it("20,000 文字は通る", () => {
    const targetText = "あ".repeat(TARGET_TEXT_MAX_LENGTH);
    expect(generateReplyDraftInputSchema.safeParse({ targetText, instruction: "" }).success).toBe(true);
  });

  it("20,001 文字は「返信対象は 20,000 文字までです」", () => {
    const targetText = "あ".repeat(TARGET_TEXT_MAX_LENGTH + 1);
    expect(fieldErrors({ targetText, instruction: "" }).targetText).toEqual([REPLY_DRAFT_MESSAGES.targetTextTooLong]);
  });

  it("前後の空白を除いて数え、除いた値を返す", () => {
    const targetText = ` ${"あ".repeat(TARGET_TEXT_MAX_LENGTH)}\n`;
    const result = generateReplyDraftInputSchema.parse({ targetText, instruction: "" });
    expect(result.targetText).toBe("あ".repeat(TARGET_TEXT_MAX_LENGTH));
  });

  it("文字数は書記素ではなく文字列長で数える", () => {
    // 絵文字 1 つは文字列長 2（コードポイントでは 1）
    expect(TARGET_TEXT_MAX_LENGTH % 2).toBe(0);
    const fits = "😀".repeat(TARGET_TEXT_MAX_LENGTH / 2);
    expect(generateReplyDraftInputSchema.safeParse({ targetText: fits, instruction: "" }).success).toBe(true);
    expect(fieldErrors({ targetText: `${fits}a`, instruction: "" }).targetText).toEqual([
      REPLY_DRAFT_MESSAGES.targetTextTooLong,
    ]);
  });
});

describe("generateReplyDraftInputSchema の返信の指示", () => {
  it("0 文字は通る", () => {
    expect(generateReplyDraftInputSchema.safeParse({ targetText: "a", instruction: "" }).success).toBe(true);
  });

  it("500 文字は通る", () => {
    const instruction = "あ".repeat(INSTRUCTION_MAX_LENGTH);
    expect(generateReplyDraftInputSchema.safeParse({ targetText: "a", instruction }).success).toBe(true);
  });

  it("501 文字は「返信の指示は 500 文字までです」", () => {
    const instruction = "あ".repeat(INSTRUCTION_MAX_LENGTH + 1);
    expect(fieldErrors({ targetText: "a", instruction }).instruction).toEqual([
      REPLY_DRAFT_MESSAGES.instructionTooLong,
    ]);
  });

  it("前後の空白も数える", () => {
    const instruction = ` ${"あ".repeat(INSTRUCTION_MAX_LENGTH)}`;
    expect(fieldErrors({ targetText: "a", instruction }).instruction).toEqual([
      REPLY_DRAFT_MESSAGES.instructionTooLong,
    ]);
  });
});

describe("generateReplyDraftInputSchema の案件", () => {
  it("projectId は省略できる", () => {
    expect(generateReplyDraftInputSchema.parse({ targetText: "a", instruction: "" }).projectId).toBeUndefined();
  });

  it("projectId の空文字は通さない", () => {
    expect(fieldErrors({ targetText: "a", instruction: "", projectId: "" }).projectId).toHaveLength(1);
  });

  it("projectScope は省略すると contact", () => {
    expect(generateReplyDraftInputSchema.parse({ targetText: "a", instruction: "" }).projectScope).toBe("contact");
    expect(
      generateReplyDraftInputSchema.parse({ targetText: "a", instruction: "", projectId: "p1" }).projectScope,
    ).toBe("contact");
  });

  it("projectScope は contact と organization を受け付ける", () => {
    for (const projectScope of ["contact", "organization"] as const) {
      const result = generateReplyDraftInputSchema.parse({
        targetText: "a",
        instruction: "",
        projectId: "p1",
        projectScope,
      });
      expect(result.projectScope).toBe(projectScope);
    }
  });

  it("projectScope は contact・organization 以外を通さない", () => {
    for (const projectScope of ["", "all", "Organization", null, 1]) {
      expect(
        fieldErrors({ targetText: "a", instruction: "", projectId: "p1", projectScope }).projectScope,
      ).toHaveLength(1);
    }
  });
});

describe("recordReplyCopyInputSchema", () => {
  const valid = { replyDraftId: "draft_1", text: "a", trigger: "auto" };

  it("1 文字・20,000 文字は通る", () => {
    expect(recordReplyCopyInputSchema.safeParse(valid).success).toBe(true);
    expect(recordReplyCopyInputSchema.safeParse({ ...valid, text: "あ".repeat(20_000) }).success).toBe(true);
  });

  it("0 文字・20,001 文字は通さない", () => {
    expect(recordReplyCopyInputSchema.safeParse({ ...valid, text: "" }).success).toBe(false);
    expect(recordReplyCopyInputSchema.safeParse({ ...valid, text: "あ".repeat(20_001) }).success).toBe(false);
  });

  it("文字数は文字列長で数える", () => {
    expect(recordReplyCopyInputSchema.safeParse({ ...valid, text: "😀".repeat(10_000) }).success).toBe(true);
    expect(recordReplyCopyInputSchema.safeParse({ ...valid, text: `${"😀".repeat(10_000)}a` }).success).toBe(false);
  });

  it("trigger は auto と button だけ", () => {
    expect(recordReplyCopyInputSchema.safeParse({ ...valid, trigger: "button" }).success).toBe(true);
    expect(recordReplyCopyInputSchema.safeParse({ ...valid, trigger: "paste" }).success).toBe(false);
  });
});

describe("modelOutputSchema", () => {
  it("設計メモの形の出力を受け付ける", () => {
    const output = {
      projectId: "p1",
      citations: [{ id: "c1", sourceId: "s1", quote: "12/14にB社へ提供予定。" }],
      segments: [
        { text: "開始日は12月14日です。", citationIds: ["c1"] },
        { text: "\n\nよろしくお願いいたします。", citationIds: [] },
      ],
      provisional: null,
      inferredContact: null,
    };
    expect(modelOutputSchema.parse(output)).toEqual(output);
  });

  it("仮の案件（projectId が null、provisional・inferredContact あり）を受け付ける", () => {
    const output = {
      projectId: null,
      citations: [
        { id: "c1", sourceId: REPLY_TARGET_SOURCE_ID, quote: "SanFransokyo #3に審査員として参加いただけませんか？" },
        { id: "c2", sourceId: INSTRUCTION_SOURCE_ID, quote: "日程を確認する" },
      ],
      segments: [
        { text: "ぜひ参加したいです。", citationIds: [] },
        { text: "当日の予定を確認して、改めてご連絡します。", citationIds: ["c2"] },
      ],
      provisional: {
        projectName: "c0mpiled-15 審査員参加",
        projectSummary: "ハッカソンの審査員としての参加",
        known: [{ text: "c0mpiled-15: SanFransokyo #3 の審査員の依頼", citationIds: ["c1"] }],
        pending: ["当日の予定"],
      },
      inferredContact: { clientName: "c0mpiled", contactName: null, contactTitle: null },
    };
    expect(modelOutputSchema.parse(output)).toEqual(output);
  });

  it("provisional・inferredContact は省略できない（structured outputs ではすべての項目を必須にする）", () => {
    const output = { projectId: "p1", citations: [], segments: [] };
    expect(modelOutputSchema.safeParse(output).success).toBe(false);
    expect(modelOutputSchema.safeParse({ ...output, provisional: null }).success).toBe(false);
    expect(modelOutputSchema.safeParse({ ...output, inferredContact: null }).success).toBe(false);
  });

  it("仮の案件の項目の型が違えば通さない", () => {
    const base = { projectId: null, citations: [], segments: [], inferredContact: null };
    expect(
      modelOutputSchema.safeParse({
        ...base,
        provisional: { projectName: "仮", projectSummary: "", known: [{ text: "x" }], pending: [] },
      }).success,
    ).toBe(false);
    expect(
      modelOutputSchema.safeParse({
        ...base,
        provisional: null,
        inferredContact: { clientName: "c0mpiled", contactName: null },
      }).success,
    ).toBe(false);
  });

  it("structured outputs の形式（zodOutputFormat）に変換できる", () => {
    const format = zodOutputFormat(modelOutputSchema);
    expect(format.type).toBe("json_schema");
    expect(format.schema).toMatchObject({
      type: "object",
      required: expect.arrayContaining(["projectId", "citations", "segments"]),
    });
  });

  it("null を取る項目と入れ子のオブジェクトも structured outputs の形式に変換でき、すべて必須になる", () => {
    const format = zodOutputFormat(modelOutputSchema);
    expect(format.schema).toMatchObject({
      required: expect.arrayContaining(["projectId", "citations", "segments", "provisional", "inferredContact"]),
      properties: {
        projectId: { type: ["string", "null"] },
        provisional: {
          anyOf: [
            {
              type: "object",
              required: expect.arrayContaining(["projectName", "projectSummary", "known", "pending"]),
              additionalProperties: false,
            },
            { type: "null" },
          ],
        },
        inferredContact: {
          anyOf: [
            {
              type: "object",
              required: expect.arrayContaining(["clientName", "contactName", "contactTitle"]),
              additionalProperties: false,
            },
            { type: "null" },
          ],
        },
      },
    });
    // 変換した形式で、仮の案件と #24 の形の両方を読める
    const provisional = {
      projectId: null,
      citations: [],
      segments: [],
      provisional: { projectName: "仮", projectSummary: "", known: [], pending: [] },
      inferredContact: { clientName: null, contactName: null, contactTitle: null },
    };
    expect(format.parse(JSON.stringify(provisional))).toEqual(provisional);
    const matched = { projectId: "p1", citations: [], segments: [], provisional: null, inferredContact: null };
    expect(format.parse(JSON.stringify(matched))).toEqual(matched);
  });
});

describe("照合の結果とソースの出どころ", () => {
  it("引用元の決まった 2 つの sourceId", () => {
    expect(REPLY_TARGET_SOURCE_ID).toBe("reply_target");
    expect(INSTRUCTION_SOURCE_ID).toBe("instruction");
  });

  it("Prisma の enum と同じ値", () => {
    expect(replyDraftMatchStatusSchema.options).toEqual(["matched", "provisional"]);
    expect(replyDraftSourceOriginSchema.options).toEqual(["source", "reply_target", "instruction"]);
  });
});

describe("generateReplyDraftInputSchema の attachments", () => {
  const attachment = {
    method: "paste",
    kind: "internal_chat",
    name: "貼り付けた会話 1",
    body: "会話",
    pageOffsets: [],
  };
  const input = (attachments?: unknown[]) => ({ targetText: "a", instruction: "", attachments });

  it("省略すると空", () => {
    const result = generateReplyDraftInputSchema.parse({ targetText: "a", instruction: "" });
    expect(result.attachments).toEqual([]);
  });

  it("5 件は通る", () => {
    const result = generateReplyDraftInputSchema.safeParse(input(Array.from({ length: 5 }, () => attachment)));
    expect(result.success).toBe(true);
    expect(result.data?.attachments).toHaveLength(5);
  });

  it("6 件は「追加できるのは 5 件までです」", () => {
    expect(fieldErrors(input(Array.from({ length: 6 }, () => attachment))).attachments).toEqual([
      ATTACHMENT_MESSAGES.tooMany,
    ]);
  });

  it("1 件でも通らなければ attachments の誤りになる", () => {
    expect(fieldErrors(input([{ ...attachment, body: " " }])).attachments).toBeDefined();
  });
});
