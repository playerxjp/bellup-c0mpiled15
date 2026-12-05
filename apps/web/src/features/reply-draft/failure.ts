import type { Db } from "./types";

// 返信案を作れなかった記録（docs/designdoc/admin-console.md の「データ」、「決めたこと」の 13）。
// 利用状況の「生成の失敗数」に使う。返信対象や指示の文は記録しない。

export type ReplyDraftFailureRecord = {
  organizationId: string;
  userId: string;
  /** 記録するのは `generation_failed` だけ（`no_match`・`sources_too_large` などは数えない） */
  reason: "generation_failed";
};

/** `reply_draft_failure` に 1 行記録する */
export async function recordReplyDraftFailure(db: Db, record: ReplyDraftFailureRecord): Promise<void> {
  await db.replyDraftFailure.create({
    data: { organizationId: record.organizationId, userId: record.userId, reason: record.reason },
    select: { id: true },
  });
}
