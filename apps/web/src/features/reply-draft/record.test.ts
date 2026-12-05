import { describe, expect, it, vi } from "vitest";
import { type ReplyDraftRecord, recordReplyCopy, saveReplyDraft } from "./record";
import type { Db } from "./types";

const record: ReplyDraftRecord = {
  organizationId: "org-sample",
  userId: "user-1",
  matchStatus: "matched",
  contactId: "contact-sato",
  projectId: "project-pilot",
  clientName: "B社",
  contactName: "佐藤 一郎",
  contactTitle: "情報システム担当者",
  contactInferred: false,
  projectName: "B社・パイロット導入",
  projectSummary: "B社チームへの自社SaaSの試験導入",
  targetText: "開始日と研修について教えてください。",
  instruction: "開始日と研修の条件を短く伝えて",
  segments: [
    { text: "12月14日にご提供予定です。", refs: [1] },
    { text: "初回トレーニング1回を含みます。", refs: [2] },
    { text: "よろしくお願いいたします。", refs: [] },
  ],
  generatedText: "12月14日にご提供予定です。初回トレーニング1回を含みます。よろしくお願いいたします。",
  knownItems: null,
  pendingItems: null,
  sources: [
    {
      ref: 1,
      origin: "source",
      sourceId: "source-chat",
      kind: "internal_chat",
      name: "社内Slack・B社パイロット",
      quote: "12/14にB社へ提供予定",
    },
    {
      ref: 2,
      origin: "source",
      sourceId: "source-contract",
      kind: "contract",
      name: "締結済み契約書・B社パイロット",
      quote: "初回トレーニング1回を含む。",
    },
  ],
  model: "stub",
};

describe("saveReplyDraft", () => {
  it("写しの列・参照したソース・sourceCount を保存し、id を返す", async () => {
    const create = vi.fn(async () => ({ id: "draft-1" }));
    const db = { replyDraft: { create } } as unknown as Db;

    expect(await saveReplyDraft(db, record)).toEqual({ id: "draft-1" });
    expect(create).toHaveBeenCalledWith({
      data: {
        organizationId: "org-sample",
        userId: "user-1",
        contactId: "contact-sato",
        projectId: "project-pilot",
        clientName: "B社",
        contactName: "佐藤 一郎",
        contactTitle: "情報システム担当者",
        projectName: "B社・パイロット導入",
        projectSummary: "B社チームへの自社SaaSの試験導入",
        targetText: "開始日と研修について教えてください。",
        instruction: "開始日と研修の条件を短く伝えて",
        generatedSegments: [
          { text: "12月14日にご提供予定です。", refs: [1] },
          { text: "初回トレーニング1回を含みます。", refs: [2] },
          { text: "よろしくお願いいたします。", refs: [] },
        ],
        generatedText: "12月14日にご提供予定です。初回トレーニング1回を含みます。よろしくお願いいたします。",
        sourceCount: 2,
        model: "stub",
        sources: {
          create: [
            {
              ref: 1,
              sourceId: "source-chat",
              kind: "internal_chat",
              name: "社内Slack・B社パイロット",
              quote: "12/14にB社へ提供予定",
            },
            {
              ref: 2,
              sourceId: "source-contract",
              kind: "contract",
              name: "締結済み契約書・B社パイロット",
              quote: "初回トレーニング1回を含む。",
            },
          ],
        },
      },
      select: { id: true },
    });
  });

  it("参照したソースがなければ sourceCount は 0", async () => {
    const create = vi.fn(async () => ({ id: "draft-2" }));
    const db = { replyDraft: { create } } as unknown as Db;

    await saveReplyDraft(db, { ...record, sources: [], segments: [{ text: "確認中です。", refs: [] }] });

    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          sourceCount: 0,
          sources: { create: [] },
          instruction: "開始日と研修の条件を短く伝えて",
        }),
      }),
    );
  });
});

describe("recordReplyCopy", () => {
  /** where の id と organizationId の両方で探す偽の DB */
  function createFakeDb() {
    const drafts = [{ id: "draft-1", organizationId: "org-sample" }];
    const findFirst = vi.fn(async (args: { where: { id: string; organizationId?: string } }) => {
      const draft = drafts.find(
        (row) =>
          row.id === args.where.id &&
          (args.where.organizationId === undefined || row.organizationId === args.where.organizationId),
      );
      return draft ? { id: draft.id } : null;
    });
    const create = vi.fn(async () => ({ id: "copy-1" }));
    const db = { replyDraft: { findFirst }, replyDraftCopy: { create } } as unknown as Db;
    return { db, findFirst, create };
  }

  it("同じ組織の記録ならコピーを 1 行記録する", async () => {
    const { db, create } = createFakeDb();

    expect(
      await recordReplyCopy(db, "org-sample", { replyDraftId: "draft-1", text: "直した文", trigger: "button" }),
    ).toBe("recorded");
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({ data: { replyDraftId: "draft-1", text: "直した文", trigger: "button" } }),
    );
  });

  it("別の組織の記録は見つけず、記録しない", async () => {
    const { db, findFirst, create } = createFakeDb();

    expect(await recordReplyCopy(db, "org-other", { replyDraftId: "draft-1", text: "文", trigger: "auto" })).toBe(
      "not_found",
    );
    expect(findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: "draft-1", organizationId: "org-other" } }),
    );
    expect(create).not.toHaveBeenCalled();
  });

  it("存在しない記録は not_found", async () => {
    const { db, create } = createFakeDb();

    expect(await recordReplyCopy(db, "org-sample", { replyDraftId: "missing", text: "文", trigger: "auto" })).toBe(
      "not_found",
    );
    expect(create).not.toHaveBeenCalled();
  });
});
