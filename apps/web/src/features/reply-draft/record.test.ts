import { describe, expect, it, vi } from "vitest";
import { NON_SOURCE_ORIGIN_NAMES, type ReplyDraftRecord, recordReplyCopy, saveReplyDraft } from "./record";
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

/** 戸上さんの例（相手が未登録）の仮の案件の記録 */
const provisionalRecord: ReplyDraftRecord = {
  organizationId: "org-sample",
  userId: "user-1",
  matchStatus: "provisional",
  contactId: null,
  projectId: null,
  clientName: "c0mpiled",
  contactName: null,
  contactTitle: null,
  contactInferred: true,
  projectName: "c0mpiled-15 審査員参加",
  projectSummary: "ハッカソンの審査員としての参加",
  targetText: "c0mpiled-15: SanFransokyo #3 の審査員をお願いできないでしょうか。",
  instruction: "日程を確認する。ぜひ出たいけど、ちょっと待って",
  segments: [
    { text: "審査員のご依頼をありがとうございます。", refs: [1] },
    { text: "ぜひ参加したいです。当日の予定を確認して、改めてご連絡します。", refs: [2] },
  ],
  generatedText: "審査員のご依頼をありがとうございます。ぜひ参加したいです。当日の予定を確認して、改めてご連絡します。",
  knownItems: [{ text: "c0mpiled-15: SanFransokyo #3 の審査員の依頼", refs: [1] }],
  pendingItems: ["当日の予定"],
  sources: [
    {
      ref: 1,
      origin: "reply_target",
      sourceId: "reply_target",
      kind: null,
      name: "返信対象",
      quote: "c0mpiled-15: SanFransokyo #3 の審査員",
    },
    {
      ref: 2,
      origin: "instruction",
      sourceId: "instruction",
      kind: null,
      name: "返信の指示",
      quote: "ぜひ出たいけど、ちょっと待って",
    },
  ],
  model: "stub",
};

describe("saveReplyDraft（仮の案件）", () => {
  function createFakeDb() {
    const create = vi.fn(async () => ({ id: "draft-provisional" }));
    // 書き込みのメソッドは呼ばれないことを確かめるためだけに置く
    const writes = {
      client: { create: vi.fn(), upsert: vi.fn(), update: vi.fn() },
      contact: { create: vi.fn(), upsert: vi.fn(), update: vi.fn() },
      project: { create: vi.fn(), upsert: vi.fn(), update: vi.fn() },
    };
    const db = { replyDraft: { create }, ...writes } as unknown as Db;
    return { db, create, writes };
  }

  it("matchStatus・projectId・仮の案件名と概要・knownItems・pendingItems を保存する", async () => {
    const { db, create } = createFakeDb();

    expect(await saveReplyDraft(db, provisionalRecord)).toEqual({ id: "draft-provisional" });
    expect(create).toHaveBeenCalledWith({
      data: {
        organizationId: "org-sample",
        userId: "user-1",
        matchStatus: "provisional",
        contactId: null,
        projectId: null,
        clientName: "c0mpiled",
        contactName: null,
        contactTitle: null,
        contactInferred: true,
        projectName: "c0mpiled-15 審査員参加",
        projectSummary: "ハッカソンの審査員としての参加",
        targetText: "c0mpiled-15: SanFransokyo #3 の審査員をお願いできないでしょうか。",
        instruction: "日程を確認する。ぜひ出たいけど、ちょっと待って",
        generatedSegments: [
          { text: "審査員のご依頼をありがとうございます。", refs: [1] },
          { text: "ぜひ参加したいです。当日の予定を確認して、改めてご連絡します。", refs: [2] },
        ],
        generatedText:
          "審査員のご依頼をありがとうございます。ぜひ参加したいです。当日の予定を確認して、改めてご連絡します。",
        knownItems: [{ text: "c0mpiled-15: SanFransokyo #3 の審査員の依頼", refs: [1] }],
        pendingItems: ["当日の予定"],
        sourceCount: 0,
        model: "stub",
        sources: {
          create: [
            {
              ref: 1,
              origin: "reply_target",
              sourceId: null,
              kind: null,
              name: "返信対象",
              quote: "c0mpiled-15: SanFransokyo #3 の審査員",
            },
            {
              ref: 2,
              origin: "instruction",
              sourceId: null,
              kind: null,
              name: "返信の指示",
              quote: "ぜひ出たいけど、ちょっと待って",
            },
          ],
        },
      },
      select: { id: true },
    });
  });

  it("登録済みの相手で仮の案件なら、相手の値をそのまま保存し contactInferred は false", async () => {
    const { db, create } = createFakeDb();

    await saveReplyDraft(db, {
      ...provisionalRecord,
      contactId: "contact-togami",
      clientName: "c0mpiled",
      contactName: "戸上",
      contactTitle: null,
      contactInferred: false,
    });

    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          matchStatus: "provisional",
          contactId: "contact-togami",
          projectId: null,
          contactName: "戸上",
          contactInferred: false,
        }),
      }),
    );
  });

  it("返信対象・指示の引用は、渡された sourceId・kind・名前によらず null と決まった名前で保存する", async () => {
    const { db, create } = createFakeDb();

    await saveReplyDraft(db, {
      ...provisionalRecord,
      sources: [
        { ref: 1, origin: "reply_target", sourceId: "x", kind: "contract", name: "別の名前", quote: "引用1" },
        { ref: 2, origin: "instruction", sourceId: null, kind: null, name: "", quote: "引用2" },
      ],
    });

    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          sources: {
            create: [
              { ref: 1, origin: "reply_target", sourceId: null, kind: null, name: "返信対象", quote: "引用1" },
              { ref: 2, origin: "instruction", sourceId: null, kind: null, name: "返信の指示", quote: "引用2" },
            ],
          },
        }),
      }),
    );
    expect(NON_SOURCE_ORIGIN_NAMES).toEqual({ reply_target: "返信対象", instruction: "返信の指示" });
  });

  it("sourceCount は origin = source の件数だけを数える", async () => {
    const { db, create } = createFakeDb();

    await saveReplyDraft(db, {
      ...record,
      sources: [
        ...record.sources,
        { ref: 3, origin: "reply_target", sourceId: null, kind: null, name: "返信対象", quote: "審査員" },
      ],
    });

    expect(create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ sourceCount: 2 }) }));
  });

  it("origin = source で kind が null の値は保存せず、例外にする", async () => {
    const { db, create } = createFakeDb();

    await expect(
      saveReplyDraft(db, {
        ...record,
        sources: [{ ref: 1, origin: "source", sourceId: "source-chat", kind: null, name: "資料", quote: "引用" }],
      }),
    ).rejects.toThrow();
    expect(create).not.toHaveBeenCalled();
  });

  it("matched では knownItems・pendingItems を書かない（列は NULL のまま）", async () => {
    const { db, create } = createFakeDb();

    await saveReplyDraft(db, record);

    const [args] = create.mock.calls[0] as unknown as [{ data: Record<string, unknown> }];
    expect(args.data).not.toHaveProperty("knownItems");
    expect(args.data).not.toHaveProperty("pendingItems");
  });

  it("client・contact・project のテーブルには書かない", async () => {
    const { db, create, writes } = createFakeDb();

    await saveReplyDraft(db, provisionalRecord);
    await saveReplyDraft(db, record);

    expect(create).toHaveBeenCalledTimes(2);
    for (const table of Object.values(writes)) {
      for (const method of Object.values(table)) expect(method).not.toHaveBeenCalled();
    }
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
