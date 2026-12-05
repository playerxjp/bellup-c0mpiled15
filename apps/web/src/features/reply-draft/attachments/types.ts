import type { AttachmentInputPayload, ParsedAttachmentInput } from "./schema";

// 返信で追加する参考資料の、画面・Server Action・src/features/reply-draft/ の関数の間で使う型
// （docs/designdoc/reply-attachments.md の「API」）。

/** 追加した資料 1 件（送る形）。サーバーの関数は検証を通った形を受け取る */
export type AttachmentInput = ParsedAttachmentInput;
/** 画面が Server Action に送る形（検証の前） */
export type { AttachmentInputPayload };

/**
 * 画面の状態として持つ追加した資料 1 件。`id` は画面の中だけの id で、サーバーには送らない。
 * 読み取り中と追加できなかった行は件数に数えず、生成に使わない。
 */
export type AttachmentDraft =
  /** 追加済み。`input` を生成のたびに送る */
  | { id: string; status: "ready"; input: AttachmentInputPayload }
  /** ファイルを読み取り中（「読み取り中…」） */
  | { id: string; status: "extracting"; fileName: string }
  /** ファイルを追加できなかった。`message` は `ATTACHMENT_MESSAGES` の理由 */
  | { id: string; status: "failed"; fileName: string; message: string };

/** 貼り付け・ファイルを追加しようとした結果。失敗は `ATTACHMENT_MESSAGES` の理由をその資料の欄に出す */
export type AttachmentAddResult = { ok: true; input: AttachmentInputPayload } | { ok: false; message: string };
