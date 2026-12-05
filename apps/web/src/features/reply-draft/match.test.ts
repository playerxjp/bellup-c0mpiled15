import { describe, expect, it, vi } from "vitest";
import {
  findMatchedContact,
  loadMatchCandidates,
  loadOrganizationProject,
  loadProjectChoices,
  loadReplyContext,
} from "./match";
import type { Db } from "./types";

const sato = { id: "c-sato", name: "佐藤 一郎", email: "sato@b-sha.example" };
const tanaka = { id: "c-tanaka", name: "田中 花子", email: "tanaka@b-sha.example" };
const suzuki = { id: "c-suzuki", name: "鈴木 次郎", email: null };

describe("findMatchedContact", () => {
  it("メールアドレスで照合する", () => {
    expect(findMatchedContact("From: sato@b-sha.example\n開始日を教えてください", [tanaka, sato])).toBe(sato);
  });

  it("メールアドレスの大文字・小文字を区別しない", () => {
    expect(findMatchedContact("From: Sato@B-SHA.Example", [sato])).toBe(sato);
  });

  it("山かっこや句読点に囲まれたメールアドレスも照合する", () => {
    expect(findMatchedContact("佐藤 <sato@b-sha.example>", [sato])).toBe(sato);
    expect(findMatchedContact("連絡先は sato@b-sha.example。", [sato])).toBe(sato);
  });

  it("メールアドレスの一部だけが一致する場合は照合しない", () => {
    expect(findMatchedContact("asato@b-sha.example", [{ ...sato, name: "佐藤" }])).toBeNull();
    expect(findMatchedContact("sato@b-sha.example.com", [{ ...sato, name: "佐藤" }])).toBeNull();
  });

  it("メールアドレスで見つからなければ、名前で照合する", () => {
    expect(findMatchedContact("鈴木次郎です。資料をお送りします。", [sato, suzuki])).toBe(suzuki);
  });

  it("名前は空白（全角を含む）を除いて比べる", () => {
    expect(findMatchedContact("佐藤一郎様", [sato])).toBe(sato);
    expect(findMatchedContact("佐藤　一郎 様", [{ ...sato, name: "佐藤一郎" }])?.id).toBe("c-sato");
    expect(findMatchedContact("佐藤\n一郎", [sato])).toBe(sato);
  });

  it("メールアドレスで一致したら、名前での一致より優先する", () => {
    // 田中さんの名前が先に現れても、メールアドレスで一致した佐藤さんを選ぶ
    expect(findMatchedContact("田中 花子さんにも共有します。\nFrom: sato@b-sha.example", [tanaka, sato])).toBe(sato);
  });

  it("メールアドレスで複数一致したら、返信対象で先に現れる相手を選ぶ", () => {
    const text = "From: tanaka@b-sha.example\n> From: sato@b-sha.example";
    expect(findMatchedContact(text, [sato, tanaka])).toBe(tanaka);
    expect(findMatchedContact(text, [tanaka, sato])).toBe(tanaka);
  });

  it("名前で複数一致したら、返信対象で先に現れる相手を選ぶ", () => {
    const text = "田中花子です。\n> 佐藤一郎です。";
    expect(findMatchedContact(text, [sato, tanaka])).toBe(tanaka);
  });

  it("同じ位置で名前が一致したら、長く一致した相手を選ぶ", () => {
    const sato2 = { id: "c-sato-short", name: "佐藤", email: null };
    expect(findMatchedContact("佐藤一郎です", [sato2, sato])).toBe(sato);
  });

  it("区別できない同姓同名は、渡された順で先の相手を選ぶ", () => {
    const first = { id: "c-1", name: "鈴木 次郎", email: null };
    const second = { id: "c-2", name: "鈴木 次郎", email: null };
    expect(findMatchedContact("鈴木次郎です", [first, second])).toBe(first);
  });

  it("一致しなければ null", () => {
    expect(findMatchedContact("はじめまして。山田です。", [sato, tanaka, suzuki])).toBeNull();
    expect(findMatchedContact("", [sato])).toBeNull();
    expect(findMatchedContact("佐藤一郎", [])).toBeNull();
  });

  it("空白だけの名前では照合しない", () => {
    expect(findMatchedContact("何かの文", [{ id: "c-empty", name: " ", email: null }])).toBeNull();
  });
});

// --- loadReplyContext ほか: 2 つの組織のデータを持つ偽の DB ---

type Row = { organizationId: string; createdAt: number };
type ContactRow = Row & {
  id: string;
  name: string;
  title: string | null;
  email: string | null;
  client: { id: string; name: string };
};
type ProjectRow = Row & {
  id: string;
  name: string;
  summary: string;
  contactIds: string[];
  client: { id: string; name: string };
};
type SourceRow = Row & {
  id: string;
  projectId: string;
  kind: "internal_chat" | "contract" | "proposal";
  name: string;
  body: string;
};

const ORG = "org-sample";
const OTHER = "org-other";

const contactRows: ContactRow[] = [
  // 別の組織の同じメールアドレスの相手を先に作っておく
  {
    organizationId: OTHER,
    createdAt: 1,
    id: "other-sato",
    name: "佐藤 一郎",
    title: null,
    email: "sato@b-sha.example",
    client: { id: "other-client", name: "B社" },
  },
  {
    organizationId: ORG,
    createdAt: 2,
    id: "sato",
    name: "佐藤 一郎",
    title: "情報システム担当者",
    email: "sato@b-sha.example",
    client: { id: "client-b", name: "B社" },
  },
  {
    organizationId: ORG,
    createdAt: 3,
    id: "tanaka",
    name: "田中 花子",
    title: "経営企画",
    email: "tanaka@b-sha.example",
    client: { id: "client-b", name: "B社" },
  },
  {
    organizationId: ORG,
    createdAt: 4,
    id: "yamada",
    name: "山田 三郎",
    title: null,
    email: "yamada@b-sha.example",
    client: { id: "client-b", name: "B社" },
  },
  // 別の組織にだけいる相手
  {
    organizationId: OTHER,
    createdAt: 5,
    id: "other-kimura",
    name: "木村 四郎",
    title: "部長",
    email: "kimura@c-sha.example",
    client: { id: "other-client-c", name: "C社" },
  },
];

const projectRows: ProjectRow[] = [
  {
    organizationId: OTHER,
    createdAt: 1,
    id: "other-project",
    name: "別チームの案件",
    summary: "",
    contactIds: ["other-sato", "sato"],
    client: { id: "other-client", name: "B社" },
  },
  {
    organizationId: ORG,
    createdAt: 2,
    id: "pilot",
    name: "B社・パイロット導入",
    summary: "試験導入",
    contactIds: ["sato", "tanaka"],
    client: { id: "client-b", name: "B社" },
  },
  {
    organizationId: ORG,
    createdAt: 3,
    id: "rollout",
    name: "B社・全社展開の検討",
    summary: "",
    contactIds: ["tanaka"],
    client: { id: "client-b", name: "B社" },
  },
  // 後から作った A社 の案件。「既存の案件を選ぶ」ではクライアント名の順で B社 より先に並ぶ
  {
    organizationId: ORG,
    createdAt: 4,
    id: "maintenance",
    name: "A社・保守",
    summary: "保守契約",
    contactIds: [],
    client: { id: "client-a", name: "A社" },
  },
];

const sourceRows: SourceRow[] = [
  {
    organizationId: OTHER,
    createdAt: 1,
    id: "other-chat",
    projectId: "pilot",
    kind: "internal_chat",
    name: "別チームの社内チャット",
    body: "別",
  },
  {
    organizationId: ORG,
    createdAt: 2,
    id: "chat",
    projectId: "pilot",
    kind: "internal_chat",
    name: "社内Slack・B社パイロット",
    body: "12/10は社内検証、12/14にB社へ提供予定。",
  },
  {
    organizationId: ORG,
    createdAt: 3,
    id: "contract",
    projectId: "pilot",
    kind: "contract",
    name: "締結済み契約書・B社パイロット",
    body: "初回トレーニング1回を含む。",
  },
  {
    organizationId: ORG,
    createdAt: 4,
    id: "proposal",
    projectId: "rollout",
    kind: "proposal",
    name: "全社展開の提案書",
    body: "提案",
  },
];

/** where で渡された organizationId だけを見て絞る偽の DB。条件を渡し忘れると別の組織の行も返る */
function createFakeDb() {
  const byOrganization = <T extends Row>(rows: T[], organizationId: string | undefined) =>
    rows
      .filter((row) => organizationId === undefined || row.organizationId === organizationId)
      .sort((a, b) => a.createdAt - b.createdAt);

  const contactFindMany = vi.fn(async (args: { where?: { organizationId?: string } }) =>
    byOrganization(contactRows, args.where?.organizationId).map(({ id, name, title, email, client }) => ({
      id,
      name,
      title,
      email,
      client,
    })),
  );

  type ProjectSelect = {
    id?: true;
    name?: true;
    summary?: true;
    sources?: { where?: { organizationId?: string } };
    client?: { select: { id?: true; name?: true } };
  };

  const toSelected = (project: ProjectRow, select: ProjectSelect) => ({
    ...(select.id && { id: project.id }),
    ...(select.name && { name: project.name }),
    ...(select.summary && { summary: project.summary }),
    ...(select.sources && {
      sources: byOrganization(sourceRows, select.sources.where?.organizationId)
        .filter((source) => source.projectId === project.id)
        .map(({ id, kind, name, body }) => ({ id, kind, name, body })),
    }),
    ...(select.client && {
      client: {
        ...(select.client.select.id && { id: project.client.id }),
        ...(select.client.select.name && { name: project.client.name }),
      },
    }),
  });

  /** orderBy の先頭が client の name なら、クライアント名・案件名・id の順。それ以外は作った順 */
  const sortProjects = (projects: ProjectRow[], orderBy: unknown) => {
    const first = Array.isArray(orderBy) ? orderBy[0] : undefined;
    if (!first || !("client" in first)) return projects;
    const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
    return [...projects].sort(
      (a, b) => compare(a.client.name, b.client.name) || compare(a.name, b.name) || compare(a.id, b.id),
    );
  };

  const projectFindMany = vi.fn(
    async (args: {
      where?: { organizationId?: string; contacts?: { some?: { contactId?: string } } };
      select: ProjectSelect;
      orderBy?: unknown;
    }) => {
      const contactId = args.where?.contacts?.some?.contactId;
      const projects = byOrganization(projectRows, args.where?.organizationId).filter(
        (project) => contactId === undefined || project.contactIds.includes(contactId),
      );
      return sortProjects(projects, args.orderBy).map((project) => toSelected(project, args.select));
    },
  );

  const projectFindFirst = vi.fn(
    async (args: { where?: { id?: string; organizationId?: string }; select: ProjectSelect }) => {
      const project = byOrganization(projectRows, args.where?.organizationId).find(
        (row) => args.where?.id === undefined || row.id === args.where.id,
      );
      return project ? toSelected(project, args.select) : null;
    },
  );

  // 書き込みのメソッドは呼ばれないことを確かめるためだけに置く
  const writes = {
    client: { create: vi.fn(), upsert: vi.fn(), update: vi.fn() },
    contact: { create: vi.fn(), upsert: vi.fn(), update: vi.fn() },
    project: { create: vi.fn(), upsert: vi.fn(), update: vi.fn() },
  };

  const db = {
    client: writes.client,
    contact: { findMany: contactFindMany, ...writes.contact },
    project: { findMany: projectFindMany, findFirst: projectFindFirst, ...writes.project },
  } as unknown as Db;
  return { db, contactFindMany, projectFindMany, projectFindFirst, writes };
}

function expectNoWrites(writes: ReturnType<typeof createFakeDb>["writes"]) {
  for (const table of Object.values(writes)) {
    for (const method of Object.values(table)) expect(method).not.toHaveBeenCalled();
  }
}

const pilotProject = {
  id: "pilot",
  name: "B社・パイロット導入",
  summary: "試験導入",
  sources: [
    {
      id: "chat",
      kind: "internal_chat",
      name: "社内Slack・B社パイロット",
      body: "12/10は社内検証、12/14にB社へ提供予定。",
    },
    {
      id: "contract",
      kind: "contract",
      name: "締結済み契約書・B社パイロット",
      body: "初回トレーニング1回を含む。",
    },
  ],
};

describe("loadReplyContext", () => {
  it("相手が一致し案件が 1 件以上なら matched と、loadMatchCandidates と同じ候補を返す", async () => {
    const text = "From: sato@b-sha.example\n開始日を教えてください";

    const context = await loadReplyContext(createFakeDb().db, ORG, text);
    const candidates = await loadMatchCandidates(createFakeDb().db, ORG, text);

    expect(context).toEqual({
      kind: "matched",
      candidates: {
        client: { id: "client-b", name: "B社" },
        contact: { id: "sato", name: "佐藤 一郎", title: "情報システム担当者" },
        projects: [pilotProject],
      },
    });
    expect(context.kind === "matched" && context.candidates).toEqual(candidates);
  });

  it("相手・案件・資料を organizationId で絞って読む", async () => {
    const { db, contactFindMany, projectFindMany } = createFakeDb();

    await loadReplyContext(db, ORG, "From: sato@b-sha.example");

    expect(contactFindMany).toHaveBeenCalledWith(expect.objectContaining({ where: { organizationId: ORG } }));
    expect(projectFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { organizationId: ORG, contacts: { some: { contactId: "sato" } } },
        select: expect.objectContaining({
          sources: expect.objectContaining({ where: { organizationId: ORG } }),
        }),
      }),
    );
  });

  it("相手が一致し案件が 0 件なら contact_only と、登録済みの相手・クライアントを返す", async () => {
    const { db, projectFindMany } = createFakeDb();

    expect(await loadReplyContext(db, ORG, "From: yamada@b-sha.example\nご相談です")).toEqual({
      kind: "contact_only",
      client: { id: "client-b", name: "B社" },
      contact: { id: "yamada", name: "山田 三郎", title: null },
    });
    expect(projectFindMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { organizationId: ORG, contacts: { some: { contactId: "yamada" } } } }),
    );
  });

  it("相手が一致しなければ unknown を返し、案件を読まない", async () => {
    const { db, projectFindMany } = createFakeDb();

    expect(await loadReplyContext(db, ORG, "From: mori@example.org\nはじめまして")).toEqual({ kind: "unknown" });
    expect(projectFindMany).not.toHaveBeenCalled();
  });

  it("別の組織にだけいる相手のメールアドレス・名前では unknown", async () => {
    const { db } = createFakeDb();

    expect(await loadReplyContext(db, ORG, "From: kimura@c-sha.example")).toEqual({ kind: "unknown" });
    expect(await loadReplyContext(db, ORG, "木村 四郎です")).toEqual({ kind: "unknown" });
    // 同じ相手は、その組織では一致する
    expect((await loadReplyContext(db, OTHER, "From: kimura@c-sha.example")).kind).toBe("contact_only");
  });

  it("別の組織では、同じメールアドレスでもその組織の相手と案件を返す", async () => {
    const { db } = createFakeDb();

    const context = await loadReplyContext(db, OTHER, "From: sato@b-sha.example");

    expect(context.kind).toBe("matched");
    if (context.kind !== "matched") return;
    expect(context.candidates.contact.id).toBe("other-sato");
    expect(context.candidates.projects.map((project) => project.id)).toEqual(["other-project"]);
  });

  it("client・contact・project のテーブルには書かない", async () => {
    const { db, writes } = createFakeDb();

    await loadReplyContext(db, ORG, "From: sato@b-sha.example");
    await loadReplyContext(db, ORG, "From: yamada@b-sha.example");
    await loadReplyContext(db, ORG, "From: mori@example.org");

    expectNoWrites(writes);
  });
});

describe("loadProjectChoices", () => {
  it("組織の案件だけを、クライアント名・案件名の順に { id, name, clientName } で返す", async () => {
    const { db, projectFindMany, writes } = createFakeDb();

    expect(await loadProjectChoices(db, ORG)).toEqual([
      { id: "maintenance", name: "A社・保守", clientName: "A社" },
      { id: "pilot", name: "B社・パイロット導入", clientName: "B社" },
      { id: "rollout", name: "B社・全社展開の検討", clientName: "B社" },
    ]);
    expect(projectFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { organizationId: ORG },
        orderBy: [{ client: { name: "asc" } }, { name: "asc" }, { id: "asc" }],
      }),
    );
    expectNoWrites(writes);
  });

  it("別の組織の案件は含めない", async () => {
    const { db } = createFakeDb();

    expect(await loadProjectChoices(db, OTHER)).toEqual([
      { id: "other-project", name: "別チームの案件", clientName: "B社" },
    ]);
  });

  it("案件が 0 件なら空の配列", async () => {
    const { db } = createFakeDb();

    expect(await loadProjectChoices(db, "org-empty")).toEqual([]);
  });
});

describe("loadOrganizationProject", () => {
  it("組織の案件なら、資料とクライアントを含めて返す", async () => {
    const { db, projectFindFirst, writes } = createFakeDb();

    expect(await loadOrganizationProject(db, ORG, "pilot")).toEqual({
      ...pilotProject,
      client: { id: "client-b", name: "B社" },
    });
    expect(projectFindFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "pilot", organizationId: ORG },
        select: expect.objectContaining({
          sources: expect.objectContaining({ where: { organizationId: ORG } }),
        }),
      }),
    );
    expectNoWrites(writes);
  });

  it("相手と結び付いていない案件も、組織の案件なら返す", async () => {
    const { db } = createFakeDb();

    expect(await loadOrganizationProject(db, ORG, "maintenance")).toEqual({
      id: "maintenance",
      name: "A社・保守",
      summary: "保守契約",
      sources: [],
      client: { id: "client-a", name: "A社" },
    });
  });

  it("別の組織の案件 ID では null", async () => {
    const { db } = createFakeDb();

    expect(await loadOrganizationProject(db, ORG, "other-project")).toBeNull();
  });

  it("存在しない ID では null", async () => {
    const { db } = createFakeDb();

    expect(await loadOrganizationProject(db, ORG, "missing")).toBeNull();
  });
});

describe("loadMatchCandidates", () => {
  it("organizationId で絞った相手・案件・資料だけを返す", async () => {
    const { db, contactFindMany, projectFindMany } = createFakeDb();

    const result = await loadMatchCandidates(db, ORG, "From: sato@b-sha.example\n開始日を教えてください");

    expect(contactFindMany).toHaveBeenCalledWith(expect.objectContaining({ where: { organizationId: ORG } }));
    expect(projectFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { organizationId: ORG, contacts: { some: { contactId: "sato" } } },
        select: expect.objectContaining({
          sources: expect.objectContaining({ where: { organizationId: ORG } }),
        }),
      }),
    );
    expect(result).toEqual({
      client: { id: "client-b", name: "B社" },
      contact: { id: "sato", name: "佐藤 一郎", title: "情報システム担当者" },
      projects: [
        {
          id: "pilot",
          name: "B社・パイロット導入",
          summary: "試験導入",
          sources: [
            {
              id: "chat",
              kind: "internal_chat",
              name: "社内Slack・B社パイロット",
              body: "12/10は社内検証、12/14にB社へ提供予定。",
            },
            {
              id: "contract",
              kind: "contract",
              name: "締結済み契約書・B社パイロット",
              body: "初回トレーニング1回を含む。",
            },
          ],
        },
      ],
    });
  });

  it("別の組織では、同じメールアドレスでもその組織の相手と案件を返す", async () => {
    const { db } = createFakeDb();

    const result = await loadMatchCandidates(db, OTHER, "From: sato@b-sha.example");

    expect(result?.contact.id).toBe("other-sato");
    expect(result?.projects.map((project) => project.id)).toEqual(["other-project"]);
    expect(result?.projects[0]?.sources).toEqual([]);
  });

  it("案件が複数ある相手は、すべての案件を候補として古い順に返す", async () => {
    const { db } = createFakeDb();

    const result = await loadMatchCandidates(db, ORG, "田中 花子です");

    expect(result?.contact.id).toBe("tanaka");
    expect(result?.projects.map((project) => project.id)).toEqual(["pilot", "rollout"]);
  });

  it("一致する相手がいなければ null を返し、案件を読まない", async () => {
    const { db, projectFindMany } = createFakeDb();

    expect(await loadMatchCandidates(db, ORG, "From: someone@example.com")).toBeNull();
    expect(projectFindMany).not.toHaveBeenCalled();
  });

  it("相手は一致しても案件がなければ null", async () => {
    const { db, projectFindMany } = createFakeDb();

    expect(await loadMatchCandidates(db, ORG, "From: yamada@b-sha.example")).toBeNull();
    expect(projectFindMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { organizationId: ORG, contacts: { some: { contactId: "yamada" } } } }),
    );
  });

  it("相手は古い順に読み、同姓同名では古い方を選ぶ", async () => {
    const { db, contactFindMany } = createFakeDb();

    await loadMatchCandidates(db, ORG, "佐藤一郎");

    expect(contactFindMany).toHaveBeenCalledWith(
      expect.objectContaining({ orderBy: [{ createdAt: "asc" }, { id: "asc" }] }),
    );
  });
});
