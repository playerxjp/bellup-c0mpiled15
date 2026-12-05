import { z } from "zod";
import type { SourceKind } from "../schema";

// 返信で追加する参考資料の入力のスキーマと上限（docs/designdoc/reply-attachments.md の「API」）。
// 画面の確認（add.ts・extract.ts）と Server Action で同じ定数とメッセージを使う。
// 文字数は reply-draft と同じく JavaScript の文字列長（UTF-16 のコード単位）で数える。
//
// `../schema.ts` が `generateReplyDraftInputSchema` でこのファイルを読み込むので、循環しないよう
// `../schema.ts` から値は読み込まない（型だけ）。種類の値は `sourceKindSchema` と同じであることを
// `schema.test.ts` で確かめる。

/** 1 回の返信で追加できる資料の件数 */
export const ATTACHMENT_MAX_COUNT = 5;
/** 貼り付けた会話の上限（前後の空白を除いた文字数） */
export const PASTE_MAX_LENGTH = 20_000;
/** ファイルの大きさの上限（バイト。10 MB を 10 進で数える） */
export const FILE_MAX_BYTES = 10_000_000;
/** ファイルから取り出した本文の上限（整えたあとの文字数） */
export const FILE_BODY_MAX_LENGTH = 50_000;
/** 名前の上限（前後の空白を除いた文字数） */
export const ATTACHMENT_NAME_MAX_LENGTH = 200;
/** PDF のページの区切りの件数の上限 */
export const PAGE_OFFSETS_MAX_COUNT = 2_000;

/** 利用者に見せる文言。理由の 7 つと「名前を入力してください」は #28 と一字一句同じ */
export const ATTACHMENT_MESSAGES = {
  tooMany: "追加できるのは 5 件までです",
  pasteEmpty: "貼り付けた会話が空です",
  pasteTooLong: "貼り付けた会話が長すぎます（20,000 文字まで）",
  unsupportedFormat: "対応していない形式です（.docx・.pdf・.txt・.md を選んでください）",
  fileTooLarge: "ファイルが大きすぎます（10 MB まで）",
  unreadable: "文字を読み取れません",
  bodyTooLong: "本文が長すぎます（50,000 文字まで）",
  nameRequired: "名前を入力してください",
  nameTooLong: "名前は 200 文字までです",
} as const;

/** 追加の方法。Prisma の enum AttachmentMethod と同じ値 */
export const attachmentMethodSchema = z.enum(["paste", "file"]);
export type AttachmentMethod = z.infer<typeof attachmentMethodSchema>;

/** ファイルの形式。Prisma の enum AttachmentFileFormat と同じ値 */
export const attachmentFileFormatSchema = z.enum(["pdf", "docx", "txt", "md"]);
export type AttachmentFileFormat = z.infer<typeof attachmentFileFormatSchema>;

/** 資料の種類。`../schema.ts` の `sourceKindSchema`（Prisma の enum SourceKind）と同じ値 */
export const attachmentKindSchema = z.enum(["internal_chat", "contract", "proposal"] as const satisfies SourceKind[]);

/** 種類の初期値。貼り付けは「社内チャット」、ファイルは「契約書」 */
export const ATTACHMENT_DEFAULT_KIND = {
  paste: "internal_chat",
  file: "contract",
} as const satisfies Record<AttachmentMethod, SourceKind>;

/** 貼り付けた会話の名前の初期値の前半。「貼り付けた会話 1」 */
export const PASTE_NAME_PREFIX = "貼り付けた会話";

/**
 * 追加した資料 1 件（Server Action に送る形）。
 * 貼り付けの `body` は前後の空白を除いた値になる。ファイルの `body` は画面で整えたもの（`pageOffsets` の
 * 位置がずれないよう、ここでは変えない）。
 * 構造の誤り（`file` なのに `fileFormat` がない など）は画面を通っていれば起きないので、利用者向けの文言を付けない。
 */
export const attachmentInputSchema = z
  .object({
    method: attachmentMethodSchema,
    kind: attachmentKindSchema,
    name: z
      .string()
      .trim()
      .refine((value) => value.length >= 1, ATTACHMENT_MESSAGES.nameRequired)
      .refine((value) => value.length <= ATTACHMENT_NAME_MAX_LENGTH, ATTACHMENT_MESSAGES.nameTooLong),
    body: z.string(),
    /** `file` のときだけ */
    fileFormat: attachmentFileFormatSchema.optional(),
    /** バイト。`file` のときだけ */
    fileSize: z
      .number()
      .int()
      .min(0)
      .refine((value) => value <= FILE_MAX_BYTES, ATTACHMENT_MESSAGES.fileTooLarge)
      .optional(),
    /** `pdf` の各ページの本文の開始位置。`pdf` 以外は空 */
    pageOffsets: z.array(z.number().int()),
  })
  .superRefine((value, ctx) => {
    const issue = (path: string, message: string) => ctx.addIssue({ code: "custom", path: [path], message });

    if (value.method === "paste") {
      const length = value.body.trim().length;
      if (length < 1) issue("body", ATTACHMENT_MESSAGES.pasteEmpty);
      else if (length > PASTE_MAX_LENGTH) issue("body", ATTACHMENT_MESSAGES.pasteTooLong);
      if (value.fileFormat !== undefined) issue("fileFormat", "貼り付けには形式を付けません");
      if (value.fileSize !== undefined) issue("fileSize", "貼り付けには大きさを付けません");
      if (value.pageOffsets.length > 0) issue("pageOffsets", "貼り付けにはページの区切りを付けません");
      return;
    }

    if (value.body.length < 1) issue("body", ATTACHMENT_MESSAGES.unreadable);
    else if (value.body.length > FILE_BODY_MAX_LENGTH) issue("body", ATTACHMENT_MESSAGES.bodyTooLong);
    if (value.fileFormat === undefined) issue("fileFormat", "ファイルの形式がありません");
    if (value.fileSize === undefined) issue("fileSize", "ファイルの大きさがありません");

    const offsets = value.pageOffsets;
    if (value.fileFormat !== "pdf") {
      if (offsets.length > 0) issue("pageOffsets", "PDF 以外にはページの区切りを付けません");
      return;
    }
    if (offsets.length < 1 || offsets.length > PAGE_OFFSETS_MAX_COUNT) {
      issue("pageOffsets", `ページの区切りは 1〜${PAGE_OFFSETS_MAX_COUNT} 件です`);
    } else if (offsets[0] !== 0) {
      issue("pageOffsets", "ページの区切りの先頭は 0 です");
    } else if (offsets.some((offset, index) => index > 0 && offset <= offsets[index - 1])) {
      issue("pageOffsets", "ページの区切りは増えていく値です");
    } else if (offsets.some((offset) => offset >= value.body.length)) {
      issue("pageOffsets", "ページの区切りは本文の長さ未満です");
    }
  })
  .transform((value) => (value.method === "paste" ? { ...value, body: value.body.trim() } : value));

/** 画面が Server Action に送る形 */
export type AttachmentInputPayload = z.input<typeof attachmentInputSchema>;
/** 検証を通った形（貼り付けの `body` は前後の空白を除いたもの） */
export type ParsedAttachmentInput = z.output<typeof attachmentInputSchema>;

/** `generateReplyDraftInputSchema` の `attachments`。省略時は空、0〜5 件 */
export const attachmentsInputSchema = z
  .array(attachmentInputSchema)
  .max(ATTACHMENT_MAX_COUNT, ATTACHMENT_MESSAGES.tooMany)
  .default([]);
