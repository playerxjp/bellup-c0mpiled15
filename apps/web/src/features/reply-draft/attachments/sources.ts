import type { CandidateProject, CandidateSource, NumberedSource } from "../types";
import type { AttachmentInput } from "./types";

// 追加した資料を生成・検証・番号付けに渡す（docs/designdoc/reply-attachments.md の「AI」）。

/** 追加した資料の `sourceId` の前半。追加した順に `attachment:1`〜`attachment:5` */
export const ATTACHMENT_SOURCE_ID_PREFIX = "attachment:";

/** 追加した資料に、追加した順で `attachment:N` の id を振る */
export function toAttachmentSources(attachments: readonly AttachmentInput[]): CandidateSource[] {
  return attachments.map((attachment, index) => ({
    id: `${ATTACHMENT_SOURCE_ID_PREFIX}${index + 1}`,
    kind: attachment.kind,
    name: attachment.name,
    body: attachment.body,
  }));
}

/** 候補の各案件の `sources` の後ろに追加した資料を並べる（`validateModelOutput`・`numberCitations` に渡す） */
export function withAttachmentSources(
  projects: readonly CandidateProject[],
  attachmentSources: readonly CandidateSource[],
): CandidateProject[] {
  return projects.map((project) => ({ ...project, sources: [...project.sources, ...attachmentSources] }));
}

/** 引用の始まる位置が含まれるページ（1 始まり）。見つからない・ページの区切りがなければ null */
export function pageOfQuote(body: string, pageOffsets: readonly number[], quote: string): number | null {
  if (pageOffsets.length === 0) return null;
  const trimmed = quote.trim();
  if (trimmed === "") return null;
  // 同じ文が複数あれば最初の位置を使う
  const start = body.indexOf(trimmed);
  if (start < 0) return null;
  let page = 0;
  for (const [index, offset] of pageOffsets.entries()) {
    if (offset > start) break;
    page = index + 1;
  }
  return page === 0 ? null : page;
}

/** `attachment:N` の N（1 以上の整数）。追加した資料の id でなければ null */
function attachmentPosition(sourceId: string): number | null {
  if (!sourceId.startsWith(ATTACHMENT_SOURCE_ID_PREFIX)) return null;
  const rest = sourceId.slice(ATTACHMENT_SOURCE_ID_PREFIX.length);
  if (!/^[1-9]\d*$/.test(rest)) return null;
  return Number(rest);
}

/** 追加した資料からの引用に `attachment`（PDF ならページ番号）を付ける */
export function markAttachmentSources(
  numbered: readonly NumberedSource[],
  attachments: readonly AttachmentInput[],
): NumberedSource[] {
  return numbered.map((source) => {
    if (source.origin !== "source") return source;
    const position = attachmentPosition(source.sourceId);
    const attachment = position === null ? undefined : attachments[position - 1];
    if (position === null || !attachment) return source;
    const page =
      attachment.fileFormat === "pdf" ? pageOfQuote(attachment.body, attachment.pageOffsets, source.quote) : null;
    return { ...source, attachment: { position, page } };
  });
}
