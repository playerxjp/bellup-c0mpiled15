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

/** 返信対象・指示の引用を保存するときの名前（資料の名前の代わり） */
export const NON_SOURCE_ORIGIN_NAMES = {
  reply_target: "返信対象",
  instruction: "返信の指示",
} as const satisfies Record<Exclude<ReplyDraftSourceOrigin, "source">, string>;

/**
 * 参照したソースを保存する行にする。返信対象・指示は `sourceId`・`kind` を null、名前を「返信対象」「返信の指示」にする。
 * 登録済みの資料（`origin = source`）で `kind` が null なら例外を投げる
 */
function toSourceRow({ ref, origin, sourceId, kind, name, quote }: ReplyDraftRecord["sources"][number]) {
  if (origin === "source") {
    if (kind === null) throw new Error(`reply draft source ${ref} has origin "source" but no kind`);
    return { ref, origin, sourceId, kind, name, quote };
  }
  return { ref, origin, sourceId: null, kind: null, name: NON_SOURCE_ORIGIN_NAMES[origin], quote };
}

/**
 * 返信案と参照したソースを保存する。`reply_draft` と `reply_draft_source` だけに書き、
 * 仮の案件・推測した相手を `client`・`contact`・`project` のテーブルには作らない
 */
export async function saveReplyDraft(db: Db, record: ReplyDraftRecord): Promise<{ id: string }> {
  // 書き込む前に検証し、kind のない資料を 1 行も保存しない
  const sources = record.sources.map(toSourceRow);

  return db.replyDraft.create({
    data: {
      organizationId: record.organizationId,
      userId: record.userId,
      matchStatus: record.matchStatus,
      contactId: record.contactId,
      projectId: record.projectId,
      clientName: record.clientName,
      contactName: record.contactName,
      contactTitle: record.contactTitle,
      contactInferred: record.contactInferred,
      projectName: record.projectName,
      projectSummary: record.projectSummary,
      targetText: record.targetText,
      instruction: record.instruction,
      generatedSegments: toJsonSegments(record.segments),
      generatedText: record.generatedText,
      // null は書かず、列の既定（NULL）に任せる（Prisma の Json? には null を直接渡せない）
      ...(record.knownItems !== null && { knownItems: toJsonSegments(record.knownItems) }),
      ...(record.pendingItems !== null && { pendingItems: [...record.pendingItems] }),
      // 資料の根拠の件数（#24 の「資料の根拠を含む割合」の意味を変えないよう、返信対象・指示は数えない）
      sourceCount: sources.filter((source) => source.origin === "source").length,
      model: record.model,
      sources: { create: sources },
    },
    select: { id: true },
  });
}

function toJsonSegments(segments: readonly NumberedSegment[]) {
  return segments.map(({ text, refs }) => ({ text, refs: [...refs] }));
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
