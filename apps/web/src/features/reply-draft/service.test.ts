import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createStubReplyGenerator, type ReplyGenerator } from "./ai";
import { ATTACHMENT_MESSAGES, FILE_BODY_MAX_LENGTH } from "./attachments/schema";
import type { AttachmentInput } from "./attachments/types";
import type { ReplyPromptInput } from "./prompt";
import {
  generateReplyDraftInputSchema,
  REPLY_DRAFT_MESSAGES,
  SOURCES_TOTAL_MAX_LENGTH,
  TARGET_TEXT_MAX_LENGTH,
} from "./schema";
import {
  createReplyDraft,
  type ReplyDraftActionDeps,
  type ReplyDraftActor,
  runGenerateReplyDraft,
  runRecordReplyCopy,
} from "./service";
import type { CandidateProject, Db, ReplyGeneration } from "./types";

const actor: ReplyDraftActor = { organizationId: "org-sample", userId: "user-1" };

const pilot: CandidateProject = {
  id: "project-pilot",
  name: "B社・パイロット導入",
  summary: "B社チームへの自社SaaSの試験導入",
  sources: [
    {
      id: "source-chat",
      kind: "internal_chat",
      name: "社内Slack・B社パイロット",
      body: "山本: 12/10は社内検証、12/14にB社へ提供予定。",
    },
    {
      id: "source-contract",
      kind: "contract",
      name: "締結済み契約書・B社パイロット",
      body: "第3条（料金）月額100,000円（税別）とする。\n第4条（支援）本パイロットには、初回トレーニング1回を含む。",
    },
  ],
};

const rollout: CandidateProject = {
  id: "project-rollout",
  name: "B社・全社展開の検討",
  summary: "B社全社への自社SaaSの展開の検討",
  sources: [{ id: "source-proposal", kind: "proposal", name: "提案書・B社全社展開", body: "B社全社への展開案。" }],
};

const sato = {
  id: "contact-sato",
  name: "佐藤 一郎",
  title: "情報システム担当者",
  email: "sato@b-sha.example",
  client: { id: "client-b", name: "B社" },
};

const tanaka = {
  id: "contact-tanaka",
  name: "田中 花子",
  title: "経営企画",
  email: "tanaka@b-sha.example",
  client: { id: "client-b", name: "B社" },
};

/** 照合・記録に使う偽の DB。呼ばれた順を `calls` に残す */
function fakeDb({
  contacts = [sato, tanaka],
  projectsByContact = { "contact-sato": [pilot], "contact-tanaka": [pilot, rollout] } as Record<
    string,
    CandidateProject[]
  >,
  draftOrganizationId = "org-sample",
  calls = [] as string[],
} = {}) {
  const contactFindMany = vi.fn(async (args: { where: { organizationId: string } }) => {
    calls.push("contact.findMany");
    return args.where.organizationId === "org-sample" ? contacts : [];
  });
  const projectFindMany = vi.fn(async (args: { where: { contacts: { some: { contactId: string } } } }) => {
    calls.push("project.findMany");
    return projectsByContact[args.where.contacts.some.contactId] ?? [];
  });
  const replyDraftCreate = vi.fn(async (args: { data: { attachments?: { create: { position: number }[] } } }) => {
    calls.push("replyDraft.create");
    const attachments = (args.data.attachments?.create ?? []).map(({ position }) => ({
      id: `attachment-row-${position}`,
      position,
    }));
    return { id: "draft-1", attachments };
  });
  const replyDraftSourceCreateMany = vi.fn(async (args: { data: unknown[] }) => {
    calls.push("replyDraftSource.createMany");
    return { count: args.data.length };
  });
  const replyDraftFindFirst = vi.fn(async (args: { where: { id: string; organizationId: string } }) => {
    calls.push("replyDraft.findFirst");
    return args.where.id === "draft-1" && args.where.organizationId === draftOrganizationId ? { id: "draft-1" } : null;
  });
  const replyDraftCopyCreate = vi.fn(async () => {
    calls.push("replyDraftCopy.create");
    return { id: "copy-1" };
  });
  // 追加した資料を DB から読まないことを確かめるため、reply_draft_attachment は読み取りのメソッドを置かない
  const fake = {
    contact: { findMany: contactFindMany },
    project: { findMany: projectFindMany },
    replyDraft: { create: replyDraftCreate, findFirst: replyDraftFindFirst },
    replyDraftSource: { createMany: replyDraftSourceCreateMany },
    replyDraftCopy: { create: replyDraftCopyCreate },
    $transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) => {
      calls.push("$transaction");
      return fn(fake);
    }),
  };
  const db = fake as unknown as Db;
  return {
    db,
    calls,
    contactFindMany,
    projectFindMany,
    replyDraftCreate,
    replyDraftSourceCreateMany,
    replyDraftFindFirst,
    replyDraftCopyCreate,
  };
}

const satoTarget = "From: 佐藤 一郎 <sato@b-sha.example>\n開始日と研修について教えてください。";
const tanakaTarget = "From: 田中 花子 <tanaka@b-sha.example>\n全社展開の件でご相談です。";
const briefInstruction = "開始日と研修の条件を短く伝えて";

beforeEach(() => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("createReplyDraft", () => {
  it("B社の例: 相手・案件・①② のソース・番号なしの文を返し、写しを記録する", async () => {
    const { db, replyDraftCreate } = fakeDb();

    const outcome = await createReplyDraft(
      { db, generator: createStubReplyGenerator() },
      { ...actor, targetText: satoTarget, instruction: briefInstruction },
    );

    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    const { draft } = outcome;
    expect(draft.id).toBe("draft-1");
    expect(draft.client).toEqual({ name: "B社", status: "registered" });
    expect(draft.contact).toEqual({ name: "佐藤 一郎", title: "情報システム担当者", status: "registered" });
    expect(draft.project).toEqual({ id: pilot.id, name: pilot.name, summary: pilot.summary });
    expect(draft.projectCandidates).toEqual([{ id: pilot.id, name: pilot.name }]);
    expect(draft.sources).toEqual([
      { ref: 1, origin: "source", kind: "internal_chat", name: "社内Slack・B社パイロット", quote: "12/14にB社へ提供" },
      {
        ref: 2,
        origin: "source",
        kind: "contract",
        name: "締結済み契約書・B社パイロット",
        quote: "初回トレーニング1回を含む",
      },
    ]);
    expect(draft.segments.filter((segment) => segment.refs.length > 0).map((segment) => segment.refs)).toEqual([
      [1],
      [2],
    ]);
    expect(draft.plainText).toContain("12月14日");
    expect(draft.plainText).toContain("初回トレーニング1回");
    expect(draft.plainText).not.toMatch(/[①②]/);
    expect(draft.plainText).toBe(draft.segments.map((segment) => segment.text).join(""));

    expect(replyDraftCreate).toHaveBeenCalledTimes(1);
    const data = (replyDraftCreate.mock.calls[0] as unknown as [{ data: Record<string, unknown> }])[0].data;
    expect(data).toMatchObject({
      organizationId: "org-sample",
      userId: "user-1",
      contactId: "contact-sato",
      projectId: "project-pilot",
      clientName: "B社",
      contactName: "佐藤 一郎",
      projectName: "B社・パイロット導入",
      targetText: satoTarget,
      instruction: briefInstruction,
      generatedText: draft.plainText,
      sourceCount: 2,
      model: "stub",
    });
  });

  it("一致する相手がいなければ no_match で、生成も記録もしない", async () => {
    const { db, projectFindMany, replyDraftCreate } = fakeDb();
    const generate = vi.fn();

    const outcome = await createReplyDraft(
      { db, generator: { generate } },
      { ...actor, targetText: "どなたか分からない人からのメール", instruction: "" },
    );

    expect(outcome).toEqual({ ok: false, reason: "no_match" });
    expect(projectFindMany).not.toHaveBeenCalled();
    expect(generate).not.toHaveBeenCalled();
    expect(replyDraftCreate).not.toHaveBeenCalled();
  });

  it("相手に案件がなければ no_match で、生成しない", async () => {
    const { db } = fakeDb({ projectsByContact: {} });
    const generate = vi.fn();

    const outcome = await createReplyDraft(
      { db, generator: { generate } },
      { ...actor, targetText: satoTarget, instruction: "" },
    );

    expect(outcome).toEqual({ ok: false, reason: "no_match" });
    expect(generate).not.toHaveBeenCalled();
  });

  it("案件が複数なら候補すべてを AI に渡し、候補を返す", async () => {
    const { db } = fakeDb();
    const generator = createStubReplyGenerator();
    const generate = vi.spyOn(generator, "generate");

    const outcome = await createReplyDraft({ db, generator }, { ...actor, targetText: tanakaTarget, instruction: "" });

    expect(generate.mock.calls[0]?.[0].projects.map((project) => project.id)).toEqual([pilot.id, rollout.id]);
    expect(outcome.ok && outcome.draft.projectCandidates).toEqual([
      { id: pilot.id, name: pilot.name },
      { id: rollout.id, name: rollout.name },
    ]);
  });

  it("projectId で選び直すと、その案件の資料だけで作り直し、候補はすべて返す", async () => {
    const { db } = fakeDb();
    const generator = createStubReplyGenerator();
    const generate = vi.spyOn(generator, "generate");

    const outcome = await createReplyDraft(
      { db, generator },
      { ...actor, targetText: tanakaTarget, instruction: "", projectId: rollout.id },
    );

    expect(generate.mock.calls[0]?.[0].projects).toEqual([rollout]);
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.draft.project.id).toBe(rollout.id);
    expect(outcome.draft.projectCandidates).toHaveLength(2);
  });

  it("照合した相手の案件でない projectId は project_not_found で、生成しない", async () => {
    const { db } = fakeDb();
    const generate = vi.fn();

    const outcome = await createReplyDraft(
      { db, generator: { generate } },
      { ...actor, targetText: satoTarget, instruction: "", projectId: rollout.id },
    );

    expect(outcome).toEqual({ ok: false, reason: "project_not_found" });
    expect(generate).not.toHaveBeenCalled();
  });

  it("資料の本文の合計が 100,000 文字を超えたら sources_too_large で、AI を呼ばない", async () => {
    const half = SOURCES_TOTAL_MAX_LENGTH / 2;
    const big = (body: string): CandidateProject => ({
      ...pilot,
      sources: [
        { ...pilot.sources[0], id: "s1", body },
        { ...pilot.sources[1], id: "s2", body: "a".repeat(half) },
      ],
    });
    const generate = vi.fn(async () => ({ ok: false as const, reason: "api_error" as const }));

    const atLimit = fakeDb({ projectsByContact: { "contact-sato": [big("a".repeat(half))] } });
    await createReplyDraft(
      { db: atLimit.db, generator: { generate } },
      { ...actor, targetText: satoTarget, instruction: "" },
    );
    expect(generate).toHaveBeenCalledTimes(1);

    const overLimit = fakeDb({ projectsByContact: { "contact-sato": [big("a".repeat(half + 1))] } });
    const outcome = await createReplyDraft(
      { db: overLimit.db, generator: { generate } },
      { ...actor, targetText: satoTarget, instruction: "" },
    );
    expect(outcome).toEqual({ ok: false, reason: "sources_too_large" });
    expect(generate).toHaveBeenCalledTimes(1);
  });

  it("生成の失敗（タイムアウト・API の失敗・拒否）は generation_failed で、記録しない", async () => {
    for (const reason of ["timeout", "api_error", "refusal", "invalid_output"] as const) {
      const { db, replyDraftCreate } = fakeDb();
      const generator: ReplyGenerator = { generate: async () => ({ ok: false, reason }) };

      const outcome = await createReplyDraft({ db, generator }, { ...actor, targetText: satoTarget, instruction: "" });

      expect(outcome).toEqual({ ok: false, reason: "generation_failed" });
      expect(replyDraftCreate).not.toHaveBeenCalled();
      expect(console.warn).toHaveBeenLastCalledWith("reply draft generation failed", { cause: reason });
    }
  });

  it("スタブの失敗（__fail__）は generation_failed", async () => {
    const { db } = fakeDb();
    const outcome = await createReplyDraft(
      { db, generator: createStubReplyGenerator() },
      { ...actor, targetText: satoTarget, instruction: "__fail__" },
    );
    expect(outcome).toEqual({ ok: false, reason: "generation_failed" });
  });

  it("検証を通らない出力（根拠のない日付）は generation_failed", async () => {
    const { db, replyDraftCreate } = fakeDb();
    const generator: ReplyGenerator = {
      generate: async () => ({
        ok: true,
        model: "claude-opus-5-5",
        output: {
          projectId: pilot.id,
          citations: [],
          segments: [{ text: "12月14日に提供します。", citationIds: [] }],
          provisional: null,
          inferredContact: null,
        },
      }),
    };

    const outcome = await createReplyDraft({ db, generator }, { ...actor, targetText: satoTarget, instruction: "" });

    expect(outcome).toEqual({ ok: false, reason: "generation_failed" });
    expect(replyDraftCreate).not.toHaveBeenCalled();
    expect(console.warn).toHaveBeenLastCalledWith("reply draft generation failed", { cause: "unsupported_fact" });
  });
});

describe("createReplyDraft（追加した資料）", () => {
  const pasted: AttachmentInput = {
    method: "paste",
    kind: "internal_chat",
    name: "貼り付けた会話 1",
    body: "12/10は社内検証、12/14にB社へ提供予定",
    pageOffsets: [],
  };
  const pdfBody = "第1条 目的\n\n第2条 期間\n\n第3条 支援 初回トレーニング1回を含む。";
  const pdf: AttachmentInput = {
    method: "file",
    kind: "contract",
    name: "契約書.pdf",
    body: pdfBody,
    fileFormat: "pdf",
    fileSize: 12_345,
    pageOffsets: [0, 8, 16],
  };

  /** 貼り付けた会話（attachment:1）と PDF（attachment:2）を引用する生成 */
  function citingGenerator(quote = "12/14にB社へ提供予定") {
    const generate = vi.fn(
      async (_input: ReplyPromptInput): Promise<ReplyGeneration> => ({
        ok: true,
        model: "claude-opus-5-5",
        output: {
          projectId: pilot.id,
          citations: [
            { id: "c1", sourceId: "attachment:1", quote },
            { id: "c2", sourceId: "attachment:2", quote: "初回トレーニング1回を含む。" },
            { id: "c3", sourceId: "source-contract", quote: "月額100,000円（税別）" },
          ],
          segments: [
            { text: "12月14日にご提供予定です。", citationIds: ["c1"] },
            { text: "初回トレーニング1回を含みます。", citationIds: ["c2"] },
            { text: "料金は月額100,000円（税別）です。", citationIds: ["c3"] },
          ],
          provisional: null,
          inferredContact: null,
        },
      }),
    );
    return { generator: { generate } satisfies ReplyGenerator, generate };
  }

  it("入力の attachments だけを attachment:N の id で AI に渡し、案件の資料には混ぜず、DB から追加した資料を読まない", async () => {
    const calls: string[] = [];
    const { db } = fakeDb({ calls });
    const { generator, generate } = citingGenerator();

    await createReplyDraft(
      { db, generator },
      { ...actor, targetText: satoTarget, instruction: "", attachments: [pasted, pdf] },
    );

    const promptInput = generate.mock.calls[0]?.[0];
    expect(promptInput?.attachments).toEqual([
      { id: "attachment:1", kind: "internal_chat", name: "貼り付けた会話 1", body: pasted.body },
      { id: "attachment:2", kind: "contract", name: "契約書.pdf", body: pdfBody },
    ]);
    expect(promptInput?.projects).toEqual([pilot]);
    expect(calls).toEqual([
      "contact.findMany",
      "project.findMany",
      "$transaction",
      "replyDraft.create",
      "replyDraftSource.createMany",
    ]);
  });

  it("スタブ: B社の例で貼り付けた会話を追加すると、①は貼り付けた会話で「この返信で追加」の印が付く", async () => {
    const { db } = fakeDb();

    const outcome = await createReplyDraft(
      { db, generator: createStubReplyGenerator() },
      { ...actor, targetText: satoTarget, instruction: briefInstruction, attachments: [pasted] },
    );

    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.draft.sources[0]).toMatchObject({ ref: 1, name: "貼り付けた会話 1", attachment: { page: null } });
    expect(outcome.draft.plainText).toContain("12月14日");
  });

  it("attachments を省略すると、AI に渡す追加した資料は空", async () => {
    const { db } = fakeDb();
    const generator = createStubReplyGenerator();
    const generate = vi.spyOn(generator, "generate");

    await createReplyDraft({ db, generator }, { ...actor, targetText: satoTarget, instruction: briefInstruction });

    expect(generate.mock.calls[0]?.[0].attachments).toEqual([]);
  });

  it("追加した資料からの引用に印（PDF はページ番号）を付けて返し、資料と引用を記録する", async () => {
    const { db, replyDraftCreate, replyDraftSourceCreateMany } = fakeDb();
    const { generator } = citingGenerator();

    const outcome = await createReplyDraft(
      { db, generator },
      { ...actor, targetText: satoTarget, instruction: "", attachments: [pasted, pdf] },
    );

    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.draft.sources).toEqual([
      {
        ref: 1,
        origin: "source",
        kind: "internal_chat",
        name: "貼り付けた会話 1",
        quote: "12/14にB社へ提供予定",
        attachment: { page: null },
      },
      {
        ref: 2,
        origin: "source",
        kind: "contract",
        name: "契約書.pdf",
        quote: "初回トレーニング1回を含む。",
        attachment: { page: 3 },
      },
      {
        ref: 3,
        origin: "source",
        kind: "contract",
        name: "締結済み契約書・B社パイロット",
        quote: "月額100,000円（税別）",
      },
    ]);

    const data = (replyDraftCreate.mock.calls[0] as unknown as [{ data: Record<string, unknown> }])[0].data;
    expect(data).toMatchObject({
      sourceCount: 3,
      sources: { create: [{ ref: 3, sourceId: "source-contract" }] },
      attachments: {
        create: [
          {
            position: 1,
            method: "paste",
            kind: "internal_chat",
            name: "貼り付けた会話 1",
            body: pasted.body,
            fileFormat: null,
            fileSize: null,
            pageOffsets: [],
            cited: true,
          },
          {
            position: 2,
            method: "file",
            kind: "contract",
            name: "契約書.pdf",
            body: pdfBody,
            fileFormat: "pdf",
            fileSize: 12_345,
            pageOffsets: [0, 8, 16],
            cited: true,
          },
        ],
      },
    });
    expect(replyDraftSourceCreateMany).toHaveBeenCalledWith({
      data: [
        expect.objectContaining({ ref: 1, sourceId: null, attachmentId: "attachment-row-1", page: null }),
        expect.objectContaining({ ref: 2, sourceId: null, attachmentId: "attachment-row-2", page: 3 }),
      ],
    });
  });

  it("引用されなかった追加した資料は cited = false で記録し、印を付けない", async () => {
    const { db, replyDraftCreate } = fakeDb();

    const outcome = await createReplyDraft(
      { db, generator: createStubReplyGenerator() },
      {
        ...actor,
        targetText: satoTarget,
        instruction: briefInstruction,
        attachments: [{ ...pasted, body: "無関係な会話" }],
      },
    );

    expect(outcome.ok && outcome.draft.sources.every((source) => !("attachment" in source))).toBe(true);
    const data = (replyDraftCreate.mock.calls[0] as unknown as [{ data: Record<string, unknown> }])[0].data;
    expect(data).toMatchObject({ attachments: { create: [{ position: 1, cited: false }] } });
  });

  it("追加した資料の本文にない引用は generation_failed（quote_not_found）で、記録しない", async () => {
    const { db, replyDraftCreate } = fakeDb();
    const { generator } = citingGenerator("12/21にB社へ提供予定");

    const outcome = await createReplyDraft(
      { db, generator },
      { ...actor, targetText: satoTarget, instruction: "", attachments: [pasted, pdf] },
    );

    expect(outcome).toEqual({ ok: false, reason: "generation_failed" });
    expect(replyDraftCreate).not.toHaveBeenCalled();
    expect(console.warn).toHaveBeenLastCalledWith("reply draft generation failed", { cause: "quote_not_found" });
  });

  it("照合が no_match なら、追加した資料があっても AI を呼ばず記録しない", async () => {
    const { db, replyDraftCreate } = fakeDb();
    const generate = vi.fn();

    const outcome = await createReplyDraft(
      { db, generator: { generate } },
      { ...actor, targetText: "どなたか分からない人からのメール", instruction: "", attachments: [pasted, pdf] },
    );

    expect(outcome).toEqual({ ok: false, reason: "no_match" });
    expect(generate).not.toHaveBeenCalled();
    expect(replyDraftCreate).not.toHaveBeenCalled();
  });

  it("登録済みの資料が 100,000 文字を超えると sources_too_large。追加した資料はこの合計に数えない", async () => {
    const big = (length: number): CandidateProject => ({
      ...pilot,
      sources: [{ ...pilot.sources[0], body: "a".repeat(length) }],
    });
    const fullFile: AttachmentInput = { ...pdf, body: "b".repeat(FILE_BODY_MAX_LENGTH), pageOffsets: [0] };
    const fiveFiles = Array.from({ length: 5 }, () => fullFile);
    const generate = vi.fn(async () => ({ ok: false as const, reason: "api_error" as const }));

    const atLimit = fakeDb({ projectsByContact: { "contact-sato": [big(SOURCES_TOTAL_MAX_LENGTH)] } });
    await createReplyDraft(
      { db: atLimit.db, generator: { generate } },
      { ...actor, targetText: satoTarget, instruction: "", attachments: fiveFiles },
    );
    expect(generate).toHaveBeenCalledTimes(1);

    const overLimit = fakeDb({ projectsByContact: { "contact-sato": [big(SOURCES_TOTAL_MAX_LENGTH + 1)] } });
    const outcome = await createReplyDraft(
      { db: overLimit.db, generator: { generate } },
      { ...actor, targetText: satoTarget, instruction: "", attachments: [pasted] },
    );
    expect(outcome).toEqual({ ok: false, reason: "sources_too_large" });
    expect(generate).toHaveBeenCalledTimes(1);
  });
});

describe("runGenerateReplyDraft", () => {
  function deps(
    overrides: Partial<ReplyDraftActionDeps & { createGenerator(): ReplyGenerator | Promise<ReplyGenerator> }> = {},
  ) {
    const calls: string[] = [];
    const fake = fakeDb({ calls });
    const authorize = vi.fn(async () => {
      calls.push("authorize");
      return actor;
    });
    const createGenerator = vi.fn(() => createStubReplyGenerator());
    return {
      ...fake,
      calls,
      authorize,
      createGenerator,
      deps: { db: fake.db, authorize, createGenerator, ...overrides },
    };
  }

  it("最初に認可を確かめてから DB を使う", async () => {
    const { deps: actionDeps, calls } = deps();

    const result = await runGenerateReplyDraft(actionDeps, { targetText: satoTarget, instruction: briefInstruction });

    expect(result.ok).toBe(true);
    expect(calls[0]).toBe("authorize");
    expect(calls).toContain("contact.findMany");
  });

  it("認可に失敗したら例外をそのまま投げ、入力の検証も DB も使わない", async () => {
    const {
      deps: actionDeps,
      calls,
      createGenerator,
    } = deps({
      authorize: async () => {
        throw new Error("forbidden");
      },
    });

    await expect(runGenerateReplyDraft(actionDeps, { targetText: "", instruction: "" })).rejects.toThrow("forbidden");
    expect(calls).toEqual([]);
    expect(createGenerator).not.toHaveBeenCalled();
  });

  it("入力が不正なら invalid と項目ごとのメッセージを返し、照合しない", async () => {
    const { deps: actionDeps, contactFindMany } = deps();

    expect(await runGenerateReplyDraft(actionDeps, { targetText: "   ", instruction: "" })).toEqual({
      ok: false,
      reason: "invalid",
      fieldErrors: { targetText: [REPLY_DRAFT_MESSAGES.targetTextRequired] },
    });
    expect(
      await runGenerateReplyDraft(actionDeps, {
        targetText: "a".repeat(TARGET_TEXT_MAX_LENGTH + 1),
        instruction: "a".repeat(501),
      }),
    ).toEqual({
      ok: false,
      reason: "invalid",
      fieldErrors: {
        targetText: [REPLY_DRAFT_MESSAGES.targetTextTooLong],
        instruction: [REPLY_DRAFT_MESSAGES.instructionTooLong],
      },
    });
    expect(contactFindMany).not.toHaveBeenCalled();
  });

  it("返信対象の前後の空白を除いて照合・記録する", async () => {
    const { deps: actionDeps, replyDraftCreate } = deps();

    await runGenerateReplyDraft(actionDeps, { targetText: `  ${satoTarget}\n\n`, instruction: briefInstruction });

    const data = (replyDraftCreate.mock.calls[0] as unknown as [{ data: { targetText: string } }])[0].data;
    expect(data.targetText).toBe(satoTarget);
  });

  it("no_match・generation_failed をそのまま返す", async () => {
    const { deps: actionDeps } = deps();

    expect(await runGenerateReplyDraft(actionDeps, { targetText: "知らない人", instruction: "" })).toEqual({
      ok: false,
      reason: "no_match",
    });
    expect(await runGenerateReplyDraft(actionDeps, { targetText: satoTarget, instruction: "__fail__" })).toEqual({
      ok: false,
      reason: "generation_failed",
    });
  });

  it("sources_too_large をそのまま返す", async () => {
    const calls: string[] = [];
    const huge: CandidateProject = {
      ...pilot,
      sources: [{ ...pilot.sources[0], body: "a".repeat(SOURCES_TOTAL_MAX_LENGTH + 1) }],
    };
    const { db } = fakeDb({ calls, projectsByContact: { "contact-sato": [huge] } });

    expect(
      await runGenerateReplyDraft(
        { db, authorize: async () => actor, createGenerator: () => createStubReplyGenerator() },
        { targetText: satoTarget, instruction: "" },
      ),
    ).toEqual({ ok: false, reason: "sources_too_large" });
  });

  it("照合した相手の案件でない projectId は not_found（Server Action が notFound() を呼ぶ）", async () => {
    const { deps: actionDeps } = deps();

    expect(
      await runGenerateReplyDraft(actionDeps, { targetText: satoTarget, instruction: "", projectId: rollout.id }),
    ).toEqual({ ok: false, reason: "not_found" });
  });

  describe("attachments", () => {
    const pasted = {
      method: "paste",
      kind: "internal_chat",
      name: "貼り付けた会話 1",
      body: "  会話  ",
      pageOffsets: [],
    };

    /** `generateReplyDraftInputSchema.safeParse` を呼んだことを `calls` に残す */
    function spyValidation(calls: string[]) {
      const original = generateReplyDraftInputSchema.safeParse.bind(generateReplyDraftInputSchema);
      return vi.spyOn(generateReplyDraftInputSchema, "safeParse").mockImplementation((input) => {
        calls.push("validate");
        return original(input);
      });
    }

    it("requireMembership（authorize）を attachments の検証より先に呼ぶ", async () => {
      const { deps: actionDeps, calls } = deps();
      spyValidation(calls);

      await runGenerateReplyDraft(actionDeps, { targetText: satoTarget, instruction: "", attachments: [pasted] });

      expect(calls.slice(0, 2)).toEqual(["authorize", "validate"]);
    });

    it("認可に失敗したら、attachments を検証せず例外をそのまま投げる", async () => {
      const calls: string[] = [];
      const { deps: actionDeps, calls: dbCalls } = deps({
        authorize: async () => {
          throw new Error("unauthenticated");
        },
      });
      const validate = spyValidation(calls);

      await expect(
        runGenerateReplyDraft(actionDeps, {
          targetText: satoTarget,
          instruction: "",
          attachments: [{ ...pasted, body: "" }],
        }),
      ).rejects.toThrow("unauthenticated");
      expect(validate).not.toHaveBeenCalled();
      expect(dbCalls).toEqual([]);
    });

    it("不正な attachments は invalid（fieldErrors.attachments）で、照合しない", async () => {
      const { deps: actionDeps, contactFindMany } = deps();

      expect(
        await runGenerateReplyDraft(actionDeps, {
          targetText: satoTarget,
          instruction: "",
          attachments: [{ ...pasted, body: "   " }],
        }),
      ).toEqual({ ok: false, reason: "invalid", fieldErrors: { attachments: [ATTACHMENT_MESSAGES.pasteEmpty] } });
      expect(
        await runGenerateReplyDraft(actionDeps, {
          targetText: satoTarget,
          instruction: "",
          attachments: Array.from({ length: 6 }, () => pasted),
        }),
      ).toEqual({ ok: false, reason: "invalid", fieldErrors: { attachments: [ATTACHMENT_MESSAGES.tooMany] } });
      expect(
        await runGenerateReplyDraft(actionDeps, { targetText: satoTarget, instruction: "", attachments: "x" }),
      ).toMatchObject({ ok: false, reason: "invalid", fieldErrors: { attachments: [expect.any(String)] } });
      expect(contactFindMany).not.toHaveBeenCalled();
    });

    it("検証を通った attachments（貼り付けは前後の空白を除いたもの）を生成に渡し、記録する", async () => {
      const generator = createStubReplyGenerator();
      const generate = vi.spyOn(generator, "generate");
      const { deps: actionDeps, replyDraftCreate } = deps({ createGenerator: () => generator });

      const result = await runGenerateReplyDraft(actionDeps, {
        targetText: satoTarget,
        instruction: briefInstruction,
        attachments: [pasted],
      });

      expect(result.ok).toBe(true);
      expect(generate.mock.calls[0]?.[0].attachments).toEqual([
        { id: "attachment:1", kind: "internal_chat", name: "貼り付けた会話 1", body: "会話" },
      ]);
      const data = (replyDraftCreate.mock.calls[0] as unknown as [{ data: Record<string, unknown> }])[0].data;
      expect(data).toMatchObject({ attachments: { create: [{ position: 1, method: "paste", body: "会話" }] } });
    });
  });
});

describe("runRecordReplyCopy", () => {
  it("最初に認可を確かめ、同じ組織の記録にコピーを 1 行記録する", async () => {
    const calls: string[] = [];
    const { db, replyDraftCopyCreate } = fakeDb({ calls });
    const authorize = async () => {
      calls.push("authorize");
      return actor;
    };

    expect(
      await runRecordReplyCopy({ db, authorize }, { replyDraftId: "draft-1", text: "編集した文", trigger: "button" }),
    ).toEqual({ ok: true });
    expect(calls).toEqual(["authorize", "replyDraft.findFirst", "replyDraftCopy.create"]);
    expect(replyDraftCopyCreate).toHaveBeenCalledWith({
      data: { replyDraftId: "draft-1", text: "編集した文", trigger: "button" },
      select: { id: true },
    });
  });

  it("認可に失敗したら例外をそのまま投げ、DB を使わない", async () => {
    const calls: string[] = [];
    const { db } = fakeDb({ calls });

    await expect(
      runRecordReplyCopy(
        {
          db,
          authorize: async () => {
            throw new Error("unauthenticated");
          },
        },
        { replyDraftId: "draft-1", text: "文", trigger: "auto" },
      ),
    ).rejects.toThrow("unauthenticated");
    expect(calls).toEqual([]);
  });

  it("入力が不正なら invalid を返し、記録しない", async () => {
    const { db, replyDraftFindFirst } = fakeDb();

    const result = await runRecordReplyCopy(
      { db, authorize: async () => actor },
      {
        replyDraftId: "draft-1",
        text: "",
        trigger: "paste",
      },
    );

    expect(result.ok).toBe(false);
    if (result.ok || result.reason !== "invalid") throw new Error("expected invalid");
    expect(Object.keys(result.fieldErrors).sort()).toEqual(["text", "trigger"]);
    expect(replyDraftFindFirst).not.toHaveBeenCalled();
  });

  it("別の組織の記録は not_found（Server Action が notFound() を呼ぶ）で、記録しない", async () => {
    const { db, replyDraftCopyCreate } = fakeDb({ draftOrganizationId: "org-other" });

    expect(
      await runRecordReplyCopy(
        { db, authorize: async () => actor },
        { replyDraftId: "draft-1", text: "文", trigger: "auto" },
      ),
    ).toEqual({ ok: false, reason: "not_found" });
    expect(replyDraftCopyCreate).not.toHaveBeenCalled();
  });
});
