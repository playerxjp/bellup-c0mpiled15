import { describe, expect, it, vi } from "vitest";
import { recordReplyDraftFailure } from "./failure";
import type { Db } from "./types";

describe("recordReplyDraftFailure", () => {
  it("組織・利用者・理由だけを reply_draft_failure に 1 行記録する", async () => {
    const create = vi.fn(async () => ({ id: "failure-1" }));
    const db = { replyDraftFailure: { create } } as unknown as Db;

    await recordReplyDraftFailure(db, { organizationId: "org-sample", userId: "user-1", reason: "generation_failed" });

    expect(create).toHaveBeenCalledTimes(1);
    expect(create).toHaveBeenCalledWith({
      data: { organizationId: "org-sample", userId: "user-1", reason: "generation_failed" },
      select: { id: true },
    });
  });

  it("記録の例外はそのまま投げる（握りつぶすのは呼び出し側）", async () => {
    const db = {
      replyDraftFailure: { create: vi.fn(async () => Promise.reject(new Error("db down"))) },
    } as unknown as Db;

    await expect(
      recordReplyDraftFailure(db, { organizationId: "org-sample", userId: "user-1", reason: "generation_failed" }),
    ).rejects.toThrow("db down");
  });
});
