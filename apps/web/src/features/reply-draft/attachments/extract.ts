import { checkFileSize, detectFileFormat } from "./add";
import { type AttachmentFileFormat, FILE_BODY_MAX_LENGTH, PAGE_OFFSETS_MAX_COUNT } from "./schema";

// ファイルの本文の取り出し（docs/designdoc/reply-attachments.md の「採用した方法と理由」、実装は #58）。
// 画面（ブラウザー側）で動かし、サーバーには本文だけを送る。DB は受け取らない。
// 同じ関数を Vitest（Node）でも試す。pdf.js は Node では worker を使わず同じスレッドで読む（下の `loadPdfjs`）。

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

/** 本文が長すぎると分かった時点で読むのをやめる（50,001 文字以上の本文の先頭だけを使うことはしない） */
class BodyTooLongError extends Error {}

/** ファイルの名前と中身から本文を取り出す。取り出しのライブラリは動的 `import()` で読み込む */
export async function extractFileText(file: { name: string; bytes: Uint8Array }): Promise<ExtractFileTextResult> {
  const fileFormat = detectFileFormat(file.name);
  if (fileFormat === null) return { ok: false, reason: "unsupported_format" };

  const fileSize = file.bytes.byteLength;
  if (checkFileSize(fileSize) !== null) return { ok: false, reason: "too_large" };

  let pages: string[];
  try {
    pages = await readPages(fileFormat, file.bytes);
  } catch (error) {
    if (error instanceof BodyTooLongError) return { ok: false, reason: "body_too_long" };
    // パスワード付き・壊れた PDF、zip でない・word/document.xml がない .docx、UTF-8 でない .txt・.md
    return { ok: false, reason: "unreadable" };
  }

  const { body, pageOffsets } = normalizeExtractedText(pages);
  // 文字の層のない PDF（スキャンしたもの）や中身が空白だけのファイルはここに当たる
  if (body.length === 0) return { ok: false, reason: "unreadable" };
  if (body.length > FILE_BODY_MAX_LENGTH) return { ok: false, reason: "body_too_long" };
  // ページの区切りは 2 文字以上あるので、2,000 ページを超える本文は 50,000 文字の上限にほぼ当たる。
  // 区切りの件数の上限（schema.ts）を超えるものも本文が長すぎるものとして扱う
  if (pageOffsets.length > PAGE_OFFSETS_MAX_COUNT) return { ok: false, reason: "body_too_long" };

  return { ok: true, fileFormat, fileSize, body, pageOffsets: fileFormat === "pdf" ? pageOffsets : [] };
}

/** ページの区切り */
const PAGE_SEPARATOR = "\n\n";

/**
 * ページごとの文字列を整えてつなぐ（改行を `\n` にそろえ、NUL 文字を除き、全体の前後の空白を除く。
 * ページは `\n\n` でつなぐ）。`pageOffsets` は各ページが本文の何文字目から始まるか
 *
 * 文字のない（空白だけの）ページが先頭や末尾にあるときも、ページ番号がずれず、`pageOffsets` が
 * 「先頭は 0・狭義の増加・本文の長さ未満」（schema.ts）を満たすようにする。
 * - 先頭の文字のないページは、ページの区切り（`\n\n`）だけを本文に残し、そのページの位置にする
 * - 末尾の文字のないページは、本文にも `pageOffsets` にも含めない（引用はそこから始まらない）
 * 文字のあるページが 1 つもなければ、本文は空で `pageOffsets` も空
 */
export function normalizeExtractedText(pages: readonly string[]): { body: string; pageOffsets: number[] } {
  const cleaned = pages.map((page) => page.replace(/\r\n?/g, "\n").replaceAll("\0", ""));
  const hasText = (page: string) => page.trim().length > 0;
  const first = cleaned.findIndex(hasText);
  if (first === -1) return { body: "", pageOffsets: [] };
  const last = cleaned.findLastIndex(hasText);

  const pageOffsets: number[] = [];
  let body = "";
  for (let index = 0; index < first; index++) {
    pageOffsets.push(body.length);
    body += PAGE_SEPARATOR;
  }
  for (let index = first; index <= last; index++) {
    if (index > first) body += PAGE_SEPARATOR;
    pageOffsets.push(body.length);
    let text = cleaned[index];
    if (index === first) text = text.trimStart();
    if (index === last) text = text.trimEnd();
    body += text;
  }
  return { body, pageOffsets };
}

/** 形式ごとにページの文字列を読む（.pdf 以外は 1 ページ）。読めなければ例外を投げる */
async function readPages(fileFormat: AttachmentFileFormat, bytes: Uint8Array): Promise<string[]> {
  switch (fileFormat) {
    case "pdf":
      return readPdfPages(bytes);
    case "docx":
      return [await readDocxText(bytes)];
    case "txt":
    case "md":
      return [readUtf8Text(bytes)];
  }
}

/**
 * UTF-8 として読む。読めないバイト列（Shift_JIS など）は例外を投げる。
 * 先頭の BOM は `TextDecoder` が除く（`ignoreBOM` の既定は false）
 */
function readUtf8Text(bytes: Uint8Array): string {
  return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
}

/** .docx の本文（段落ごとに改行 2 つ）を mammoth で読む。zip でない・word/document.xml がなければ例外を投げる */
async function readDocxText(bytes: Uint8Array): Promise<string> {
  const { default: mammoth } = await import("mammoth");
  const arrayBuffer = copyToArrayBuffer(bytes);
  // mammoth はブラウザー版（package.json の browser）が `arrayBuffer`、Node 版（Vitest）が `buffer` を読み、
  // どちらもそのまま JSZip に渡す。JSZip は ArrayBuffer を受け付けるので、同じものを両方に渡す
  const input = { arrayBuffer, buffer: arrayBuffer } as unknown as Parameters<typeof mammoth.extractRawText>[0];
  const result = await mammoth.extractRawText(input);
  return result.value;
}

/** pdf.js の読み込み。ブラウザーでは worker を 1 つだけ作って使い回す */
async function loadPdfjs() {
  // legacy の版は Node（Vitest）でも使える（通常の版は Node で警告を出し、足りない機能がある）。ブラウザーでも動く
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  if (typeof window !== "undefined" && pdfjs.GlobalWorkerOptions.workerPort === null) {
    // Next.js（Turbopack）は `new Worker(new URL(..., import.meta.url))` の先を worker として出力する（next build と
    // CSP の script-src 'self' で動くことを確かめた）。Node では pdf.js が worker を使わない設定にし、
    // 同じスレッドで pdf.worker.mjs を読むので、ここは通らない
    pdfjs.GlobalWorkerOptions.workerPort = new Worker(
      new URL("pdfjs-dist/legacy/build/pdf.worker.min.mjs", import.meta.url),
      { type: "module" },
    );
  }
  return pdfjs;
}

/** PDF のページごとの文字列を読む。パスワード付き・壊れたファイルは例外を投げる */
async function readPdfPages(bytes: Uint8Array): Promise<string[]> {
  const pdfjs = await loadPdfjs();
  // pdf.js は `data` を worker に渡して使えなくするので、写しを渡す。文字を取り出すだけなのでフォントは読み込まない。
  // cMapUrl を渡さないので、埋め込まれていない日本語フォント（Adobe-Japan1 の定義済み CMap）の文字は取り出せず、
  // 文字の層のない PDF と同じく unreadable になる
  const loadingTask = pdfjs.getDocument({
    data: bytes.slice(),
    disableFontFace: true,
    verbosity: pdfjs.VerbosityLevel.ERRORS,
  });
  try {
    const document = await loadingTask.promise;
    const pages: string[] = [];
    let visibleLength = 0;
    for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber++) {
      const page = await document.getPage(pageNumber);
      const content = await page.getTextContent();
      const text = content.items.map((item) => ("str" in item ? item.str + (item.hasEOL ? "\n" : "") : "")).join("");
      pages.push(text);
      // 空白でない文字だけで上限を超えたら、整えても上限を超えるので残りのページを読まない
      visibleLength += text.replace(/\s/g, "").length;
      if (visibleLength > FILE_BODY_MAX_LENGTH) throw new BodyTooLongError();
    }
    return pages;
  } finally {
    await loadingTask.destroy();
  }
}

/** Uint8Array の中身だけを持つ ArrayBuffer（元の配列が大きな ArrayBuffer の一部でもよいように写す） */
function copyToArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.slice().buffer;
}
