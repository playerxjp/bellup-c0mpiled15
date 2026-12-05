import type { AttachmentFileFormat } from "./schema";

// ファイルの本文の取り出し（docs/designdoc/reply-attachments.md の「採用した方法と理由」、実装は #58）。
// 画面（ブラウザー側）で動かし、サーバーには本文だけを送る。DB は受け取らない。

/** 取り出せなかった理由。確かめる順番は 形式 → 大きさ → 読み取り → 本文の長さ */
export type ExtractFailureReason = "unsupported_format" | "too_large" | "unreadable" | "body_too_long";

export type ExtractFileTextResult =
  | {
      ok: true;
      fileFormat: AttachmentFileFormat;
      /** バイト */
      fileSize: number;
      /** 整えた本文 */
      body: string;
      /** pdf の各ページの本文の開始位置。pdf 以外は空 */
      pageOffsets: number[];
    }
  | { ok: false; reason: ExtractFailureReason };

/** ファイルの名前と中身から本文を取り出す。取り出しのライブラリは動的 `import()` で読み込む */
export async function extractFileText(_file: { name: string; bytes: Uint8Array }): Promise<ExtractFileTextResult> {
  throw new Error("not implemented");
}

/**
 * ページごとの文字列を整えてつなぐ（改行を `\n` にそろえ、NUL 文字を除き、全体の前後の空白を除く。
 * ページは `\n\n` でつなぐ）。`pageOffsets` は各ページが本文の何文字目から始まるか
 */
export function normalizeExtractedText(_pages: readonly string[]): { body: string; pageOffsets: number[] } {
  throw new Error("not implemented");
}
