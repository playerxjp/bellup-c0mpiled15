// biome-ignore-all lint/correctness/noUnusedFunctionParameters: シグネチャだけを決めた段階。実装するときにこの行を消す
import type { RecordReplyCopyInput, SourceKind } from "./schema";
import type { Db, NumberedSegment } from "./types";

// 実装は #33。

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
  throw new Error("not implemented");
}

/**
 * コピーを 1 行記録する。返信案の記録が `organizationId` の組織のものでなければ記録せず "not_found"。
 */
export async function recordReplyCopy(
  db: Db,
  organizationId: string,
  input: RecordReplyCopyInput,
): Promise<"recorded" | "not_found"> {
  throw new Error("not implemented");
}
