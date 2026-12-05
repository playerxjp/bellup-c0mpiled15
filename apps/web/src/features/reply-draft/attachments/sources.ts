import type { CandidateProject, CandidateSource, NumberedSource } from "../types";
import type { AttachmentInput } from "./types";

// 追加した資料を生成・検証・番号付けに渡す（docs/designdoc/reply-attachments.md の「AI」、実装は #60）。

/** 追加した資料の `sourceId` の前半。追加した順に `attachment:1`〜`attachment:5` */
export const ATTACHMENT_SOURCE_ID_PREFIX = "attachment:";

/** 追加した資料に、追加した順で `attachment:N` の id を振る */
export function toAttachmentSources(_attachments: readonly AttachmentInput[]): CandidateSource[] {
  throw new Error("not implemented");
}

/** 候補の各案件の `sources` の後ろに追加した資料を並べる（`validateModelOutput`・`numberCitations` に渡す） */
export function withAttachmentSources(
  _projects: readonly CandidateProject[],
  _attachmentSources: readonly CandidateSource[],
): CandidateProject[] {
  throw new Error("not implemented");
}

/** 引用の始まる位置が含まれるページ（1 始まり）。見つからない・ページの区切りがなければ null */
export function pageOfQuote(_body: string, _pageOffsets: readonly number[], _quote: string): number | null {
  throw new Error("not implemented");
}

/** 追加した資料からの引用に `attachment`（PDF ならページ番号）を付ける */
export function markAttachmentSources(
  _numbered: readonly NumberedSource[],
  _attachments: readonly AttachmentInput[],
): NumberedSource[] {
  throw new Error("not implemented");
}
