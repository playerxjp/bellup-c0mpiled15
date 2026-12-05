import type { AttachmentFileFormat, AttachmentMethod } from "./attachments/schema";
import type { RecordReplyCopyInput, ReplyDraftMatchStatus, ReplyDraftSourceOrigin, SourceKind } from "./schema";
import type { Db, NumberedSegment } from "./types";

/** 生成した返信案の記録。相手・案件・資料は生成した時点の写しを持つ */
export type ReplyDraftRecord = {
  organizationId: string;
  userId: string;
  /** 登録済みの案件で作ったか、仮の案件で作ったか */
  matchStatus: ReplyDraftMatchStatus;
  /** 相手が一致しないとき null */
  contactId: string | null;
  /** 仮の案件のとき null */
  projectId: string | null;
  /** null = 不明（相手が未登録で読み取れなかった） */
  clientName: string | null;
  /** null = 不明 */
  contactName: string | null;
  contactTitle: string | null;
  /** クライアント名・相手の名前・立場が AI の推測か */
  contactInferred: boolean;
  projectName: string;
  projectSummary: string;
  targetText: string;
  instruction: string;
  segments: NumberedSegment[];
  /** 番号を除いた返信案 */
  generatedText: string;
  /** 仮の案件の「分かっていること」。`matched` では null */
  knownItems: NumberedSegment[] | null;
  /** 仮の案件の「確認待ち」。`matched` では null */
  pendingItems: string[] | null;
  /**
   * 参照したソース。`origin` が `source` 以外（返信対象・指示）のときは `sourceId`・`kind` が null。
   * `origin` が `source` のときは `kind` が null にならない
   */
  sources: {
    ref: number;
    origin: ReplyDraftSourceOrigin;
    sourceId: string | null;
    kind: SourceKind | null;
    name: string;
    quote: string;
    /**
     * 追加した資料からの引用のときだけ。`position` は `attachments[].position`、`page` は PDF のページ番号。
     * このとき `sourceId` は null（`reply_draft_source` の `attachmentId` とどちらか一方）
     */
    attachment?: { position: number; page: number | null };
  }[];
  /**
   * この返信で追加した資料（docs/designdoc/reply-attachments.md の「データ」）。同じトランザクションで
   * `reply_draft_attachment` に書く。省略は空と同じ
   */
  attachments?: {
    /** 追加した順（1〜5）。`attachment:N` の N */
    position: number;
    method: AttachmentMethod;
    kind: SourceKind;
    name: string;
    body: string;
    /** `file` のときだけ */
    fileFormat: AttachmentFileFormat | null;
    /** バイト。`file` のときだけ */
    fileSize: number | null;
    /** pdf の各ページの本文の開始位置。pdf 以外は空 */
    pageOffsets: number[];
    /** 返信案で引用されたか */
    cited: boolean;
  }[];
  /** 応答したモデル（スタブは "stub"） */
  model: string;
};

/** 返信案と参照したソースを保存する */
export async function saveReplyDraft(db: Db, record: ReplyDraftRecord): Promise<{ id: string }> {
  return db.replyDraft.create({
    data: {
      organizationId: record.organizationId,
      userId: record.userId,
      contactId: record.contactId,
      projectId: record.projectId,
      clientName: record.clientName,
      contactName: record.contactName,
      contactTitle: record.contactTitle,
      projectName: record.projectName,
      projectSummary: record.projectSummary,
      targetText: record.targetText,
      instruction: record.instruction,
      generatedSegments: record.segments.map(({ text, refs }) => ({ text, refs: [...refs] })),
      generatedText: record.generatedText,
      sourceCount: record.sources.length,
      model: record.model,
      sources: {
        create: record.sources.map(({ ref, sourceId, kind, name, quote }) => ({ ref, sourceId, kind, name, quote })),
      },
    },
    select: { id: true },
  });
}

/**
 * コピーを 1 行記録する。返信案の記録が `organizationId` の組織のものでなければ記録せず "not_found"。
 */
export async function recordReplyCopy(
  db: Db,
  organizationId: string,
  input: RecordReplyCopyInput,
): Promise<"recorded" | "not_found"> {
  const draft = await db.replyDraft.findFirst({
    where: { id: input.replyDraftId, organizationId },
    select: { id: true },
  });
  if (!draft) return "not_found";

  await db.replyDraftCopy.create({
    data: { replyDraftId: draft.id, text: input.text, trigger: input.trigger },
    select: { id: true },
  });
  return "recorded";
}
