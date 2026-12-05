import type { AttachmentFileFormat } from "./schema";

// 追加の判定（docs/designdoc/reply-attachments.md の「API」の表、実装は #58）。
// どれも純粋な関数で、追加できないときは `ATTACHMENT_MESSAGES` の理由を、追加できるときは null を返す。

/** すでに追加した件数 `count` から、もう 1 件追加できるか */
export function checkCanAdd(_count: number): string | null {
  throw new Error("not implemented");
}

/** 貼り付けた会話が空・長すぎないか */
export function checkPastedText(_text: string): string | null {
  throw new Error("not implemented");
}

/** 貼り付けた会話の名前の初期値。`pasteCount` はその返信で貼り付けを追加した回数（外したものも数える） */
export function nextPasteName(_pasteCount: number): string {
  throw new Error("not implemented");
}

/** 拡張子（大文字・小文字を区別しない）から形式を決める。対応していなければ null */
export function detectFileFormat(_fileName: string): AttachmentFileFormat | null {
  throw new Error("not implemented");
}

/** ファイルの大きさ（バイト）が上限を超えていないか */
export function checkFileSize(_bytes: number): string | null {
  throw new Error("not implemented");
}
