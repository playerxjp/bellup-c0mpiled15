import { describe, expect, it } from "vitest";
import { sourceKindSchema } from "../schema";
import {
  ATTACHMENT_DEFAULT_KIND,
  ATTACHMENT_MAX_COUNT,
  ATTACHMENT_MESSAGES,
  ATTACHMENT_NAME_MAX_LENGTH,
  attachmentFileFormatSchema,
  attachmentInputSchema,
  attachmentKindSchema,
  attachmentMethodSchema,
  FILE_BODY_MAX_LENGTH,
  FILE_MAX_BYTES,
  PASTE_MAX_LENGTH,
} from "./schema";

const paste = (overrides: Record<string, unknown> = {}) => ({
  method: "paste",
  kind: "internal_chat",
  name: "貼り付けた会話 1",
  body: "12/10は社内検証、12/14にB社へ提供予定",
  pageOffsets: [],
  ...overrides,
});

const file = (overrides: Record<string, unknown> = {}) => ({
  method: "file",
  kind: "contract",
  name: "契約書.txt",
  body: "初回トレーニング1回を含む。",
  fileFormat: "txt",
  fileSize: 1_000,
  pageOffsets: [],
  ...overrides,
});

const pdf = (overrides: Record<string, unknown> = {}) =>
  file({
    name: "契約書.pdf",
    fileFormat: "pdf",
    body: "1 ページ目\n\n2 ページ目\n\n3 ページ目",
    pageOffsets: [0, 8, 16],
    ...overrides,
  });

function errors(input: unknown) {
  const result = attachmentInputSchema.safeParse(input);
  if (result.success) return null;
  return result.error.flatten().fieldErrors as Record<string, string[] | undefined>;
}

describe("ATTACHMENT_MESSAGES", () => {
  it("#28 と同じ文言", () => {
    expect(ATTACHMENT_MESSAGES).toMatchObject({
      tooMany: "追加できるのは 5 件までです",
      pasteEmpty: "貼り付けた会話が空です",
      pasteTooLong: "貼り付けた会話が長すぎます（20,000 文字まで）",
      unsupportedFormat: "対応していない形式です（.docx・.pdf・.txt・.md を選んでください）",
      fileTooLarge: "ファイルが大きすぎます（10 MB まで）",
      unreadable: "文字を読み取れません",
      bodyTooLong: "本文が長すぎます（50,000 文字まで）",
      nameRequired: "名前を入力してください",
    });
  });
});

describe("enum と初期値", () => {
  it("Prisma の enum と同じ値", () => {
    expect(attachmentMethodSchema.options).toEqual(["paste", "file"]);
    expect(attachmentFileFormatSchema.options).toEqual(["pdf", "docx", "txt", "md"]);
  });

  it("種類は sourceKindSchema と同じ値", () => {
    expect(attachmentKindSchema.options).toEqual(sourceKindSchema.options);
  });

  it("種類の初期値は 貼り付け=社内チャット、ファイル=契約書", () => {
    expect(ATTACHMENT_DEFAULT_KIND).toEqual({ paste: "internal_chat", file: "contract" });
  });

  it("上限の定数", () => {
    expect([
      ATTACHMENT_MAX_COUNT,
      PASTE_MAX_LENGTH,
      FILE_MAX_BYTES,
      FILE_BODY_MAX_LENGTH,
      ATTACHMENT_NAME_MAX_LENGTH,
    ]).toEqual([5, 20_000, 10_000_000, 50_000, 200]);
  });
});

describe("attachmentInputSchema の貼り付けの本文", () => {
  it("0 文字は「貼り付けた会話が空です」", () => {
    expect(errors(paste({ body: "" }))?.body).toEqual([ATTACHMENT_MESSAGES.pasteEmpty]);
  });

  it("空白だけは「貼り付けた会話が空です」", () => {
    expect(errors(paste({ body: " \n\t　" }))?.body).toEqual([ATTACHMENT_MESSAGES.pasteEmpty]);
  });

  it("1 文字は通る", () => {
    expect(errors(paste({ body: "a" }))).toBeNull();
  });

  it("20,000 文字は通る（前後の空白は数えない）", () => {
    expect(errors(paste({ body: `  ${"あ".repeat(PASTE_MAX_LENGTH)}\n` }))).toBeNull();
  });

  it("20,001 文字は「貼り付けた会話が長すぎます（20,000 文字まで）」", () => {
    expect(errors(paste({ body: "あ".repeat(PASTE_MAX_LENGTH + 1) }))?.body).toEqual([
      ATTACHMENT_MESSAGES.pasteTooLong,
    ]);
  });

  it("前後の空白を除いた本文になる", () => {
    expect(attachmentInputSchema.parse(paste({ body: "  本文\n" })).body).toBe("本文");
  });
});

describe("attachmentInputSchema のファイルの本文", () => {
  it("50,000 文字は通る", () => {
    expect(errors(file({ body: "a".repeat(FILE_BODY_MAX_LENGTH) }))).toBeNull();
  });

  it("50,001 文字は「本文が長すぎます（50,000 文字まで）」", () => {
    expect(errors(file({ body: "a".repeat(FILE_BODY_MAX_LENGTH + 1) }))?.body).toEqual([
      ATTACHMENT_MESSAGES.bodyTooLong,
    ]);
  });

  it("空は「文字を読み取れません」", () => {
    expect(errors(file({ body: "" }))?.body).toEqual([ATTACHMENT_MESSAGES.unreadable]);
  });

  it("本文は変えない（ページの区切りの位置がずれないように）", () => {
    expect(attachmentInputSchema.parse(file({ body: " 本文 " })).body).toBe(" 本文 ");
  });
});

describe("attachmentInputSchema の fileSize", () => {
  it("10,000,000 は通る", () => {
    expect(errors(file({ fileSize: FILE_MAX_BYTES }))).toBeNull();
  });

  it("10,000,001 は「ファイルが大きすぎます（10 MB まで）」", () => {
    expect(errors(file({ fileSize: FILE_MAX_BYTES + 1 }))?.fileSize).toEqual([ATTACHMENT_MESSAGES.fileTooLarge]);
  });

  it("0 は通り、負の数・小数は通らない", () => {
    expect(errors(file({ fileSize: 0 }))).toBeNull();
    expect(errors(file({ fileSize: -1 }))?.fileSize).toBeDefined();
    expect(errors(file({ fileSize: 1.5 }))?.fileSize).toBeDefined();
  });
});

describe("attachmentInputSchema の名前", () => {
  it("空白だけは「名前を入力してください」", () => {
    expect(errors(paste({ name: "  　" }))?.name).toEqual([ATTACHMENT_MESSAGES.nameRequired]);
  });

  it("200 文字は通る（前後の空白は数えない）", () => {
    expect(errors(file({ name: ` ${"名".repeat(ATTACHMENT_NAME_MAX_LENGTH)} ` }))).toBeNull();
  });

  it("201 文字は通らない", () => {
    expect(errors(file({ name: "名".repeat(ATTACHMENT_NAME_MAX_LENGTH + 1) }))?.name).toEqual([
      ATTACHMENT_MESSAGES.nameTooLong,
    ]);
  });

  it("前後の空白を除いた名前になる", () => {
    expect(attachmentInputSchema.parse(file({ name: " 契約書.txt " })).name).toBe("契約書.txt");
  });
});

describe("attachmentInputSchema の方法と形式", () => {
  it("file なのに fileFormat がないのは通らない", () => {
    expect(errors(file({ fileFormat: undefined }))?.fileFormat).toBeDefined();
  });

  it("file なのに fileSize がないのは通らない", () => {
    expect(errors(file({ fileSize: undefined }))?.fileSize).toBeDefined();
  });

  it("paste なのに fileFormat があるのは通らない", () => {
    expect(errors(paste({ fileFormat: "txt" }))?.fileFormat).toBeDefined();
  });

  it("paste なのに fileSize があるのは通らない", () => {
    expect(errors(paste({ fileSize: 10 }))?.fileSize).toBeDefined();
  });

  it("docx・md は通り、それ以外の形式は通らない", () => {
    expect(errors(file({ fileFormat: "docx" }))).toBeNull();
    expect(errors(file({ fileFormat: "md" }))).toBeNull();
    expect(errors(file({ fileFormat: "xlsx" }))?.fileFormat).toBeDefined();
  });

  it("種類は 3 つのどれか", () => {
    expect(errors(paste({ kind: "proposal" }))).toBeNull();
    expect(errors(paste({ kind: "email" }))?.kind).toBeDefined();
  });
});

describe("attachmentInputSchema の pageOffsets", () => {
  it("pdf で先頭が 0・増加・本文の長さ未満は通る", () => {
    expect(errors(pdf())).toBeNull();
    expect(attachmentInputSchema.parse(pdf()).pageOffsets).toEqual([0, 8, 16]);
  });

  it("pdf で 1 ページだけ（[0]）は通る", () => {
    expect(errors(pdf({ pageOffsets: [0] }))).toBeNull();
  });

  it("pdf 以外で空でないのは通らない", () => {
    expect(errors(file({ pageOffsets: [0] }))?.pageOffsets).toBeDefined();
    expect(errors(file({ fileFormat: "docx", pageOffsets: [0] }))?.pageOffsets).toBeDefined();
    expect(errors(paste({ pageOffsets: [0] }))?.pageOffsets).toBeDefined();
  });

  it("pdf で空は通らない", () => {
    expect(errors(pdf({ pageOffsets: [] }))?.pageOffsets).toBeDefined();
  });

  it("先頭が 0 でないのは通らない", () => {
    expect(errors(pdf({ pageOffsets: [1, 8] }))?.pageOffsets).toBeDefined();
  });

  it("増加しない（同じ値・減る）のは通らない", () => {
    expect(errors(pdf({ pageOffsets: [0, 8, 8] }))?.pageOffsets).toBeDefined();
    expect(errors(pdf({ pageOffsets: [0, 16, 8] }))?.pageOffsets).toBeDefined();
  });

  it("本文の長さ以上は通らない", () => {
    const body = "1 ページ目\n\n2 ページ目";
    expect(errors(pdf({ body, pageOffsets: [0, body.length - 1] }))).toBeNull();
    expect(errors(pdf({ body, pageOffsets: [0, body.length] }))?.pageOffsets).toBeDefined();
  });

  it("2,001 件は通らない", () => {
    const pageOffsets = Array.from({ length: 2_001 }, (_, index) => index);
    expect(errors(pdf({ body: "a".repeat(3_000), pageOffsets }))?.pageOffsets).toBeDefined();
    expect(errors(pdf({ body: "a".repeat(3_000), pageOffsets: pageOffsets.slice(0, 2_000) }))).toBeNull();
  });
});
