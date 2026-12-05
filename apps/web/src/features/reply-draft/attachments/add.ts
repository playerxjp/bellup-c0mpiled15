import {
  ATTACHMENT_MAX_COUNT,
  ATTACHMENT_MESSAGES,
  type AttachmentFileFormat,
  FILE_MAX_BYTES,
  PASTE_MAX_LENGTH,
  PASTE_NAME_PREFIX,
} from "./schema";

// 追加の判定（docs/designdoc/reply-attachments.md の「API」の表、実装は #58）。
// どれも純粋な関数で、追加できないときは `ATTACHMENT_MESSAGES` の理由を、追加できるときは null を返す。
// 上限は Server Action の zod スキーマ（schema.ts）と同じ定数を使う。

/** すでに追加した件数 `count` から、もう 1 件追加できるか */
export function checkCanAdd(count: number): string | null {
  return count < ATTACHMENT_MAX_COUNT ? null : ATTACHMENT_MESSAGES.tooMany;
}

/** 貼り付けた会話が空・長すぎないか（前後の空白を除いた文字数で数える。送るときも前後の空白を除く） */
export function checkPastedText(text: string): string | null {
  const length = text.trim().length;
  if (length < 1) return ATTACHMENT_MESSAGES.pasteEmpty;
  if (length > PASTE_MAX_LENGTH) return ATTACHMENT_MESSAGES.pasteTooLong;
  return null;
}

/** 貼り付けた会話の名前の初期値。`pasteCount` はその返信で貼り付けを追加した回数（外したものも数える） */
export function nextPasteName(pasteCount: number): string {
  return `${PASTE_NAME_PREFIX} ${pasteCount + 1}`;
}

/** 対応している拡張子と形式 */
const FILE_FORMAT_BY_EXTENSION: Readonly<Record<string, AttachmentFileFormat>> = {
  pdf: "pdf",
  docx: "docx",
  txt: "txt",
  md: "md",
};

/** 拡張子（大文字・小文字を区別しない）から形式を決める。対応していなければ null */
export function detectFileFormat(fileName: string): AttachmentFileFormat | null {
  const dot = fileName.lastIndexOf(".");
  if (dot === -1) return null;
  const extension = fileName.slice(dot + 1).toLowerCase();
  return Object.hasOwn(FILE_FORMAT_BY_EXTENSION, extension) ? FILE_FORMAT_BY_EXTENSION[extension] : null;
}

/** ファイルの大きさ（バイト）が上限を超えていないか */
export function checkFileSize(bytes: number): string | null {
  return bytes <= FILE_MAX_BYTES ? null : ATTACHMENT_MESSAGES.fileTooLarge;
}
