import type { RecordReplyCopyInput, SourceKind } from "./schema";
import type { Db, NumberedSegment } from "./types";

/** 生成した返信案の記録。相手・案件・資料は生成した時点の写しを持つ */
export type ReplyDraftRecord = {
  organizationId: string;
  userId: string;
  contactId: string;
  projectId: string;
  clientName: string;
  contactName: string;
  contactTitle: string | null;
  projectName: string;
  projectSummary: string;
  targetText: string;
  instruction: string;
  segments: NumberedSegment[];
  /** 番号を除いた返信案 */
  generatedText: string;
  sources: { ref: number; sourceId: string; kind: SourceKind; name: string; quote: string }[];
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
