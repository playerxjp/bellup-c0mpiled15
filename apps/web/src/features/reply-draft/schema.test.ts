import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { describe, expect, it } from "vitest";
import {
  generateReplyDraftInputSchema,
  INSTRUCTION_MAX_LENGTH,
  modelOutputSchema,
  REPLY_DRAFT_MESSAGES,
  recordReplyCopyInputSchema,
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
    };
    expect(modelOutputSchema.parse(output)).toEqual(output);
  });

  it("structured outputs の形式（zodOutputFormat）に変換できる", () => {
    const format = zodOutputFormat(modelOutputSchema);
    expect(format.type).toBe("json_schema");
    expect(format.schema).toMatchObject({
      type: "object",
      required: expect.arrayContaining(["projectId", "citations", "segments"]),
    });
  });
});
