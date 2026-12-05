import { describe, expect, it, vi } from "vitest";
import { checkProjectContacts, createProject, deleteProject, getProject, updateProject } from "./projects";
import { type ProjectInput, REGISTRATION_MESSAGES } from "./schema";
import type { Actor, Db } from "./types";

type Where = Record<string, unknown>;

/** where の各キーを、値・`{ not }`・`{ in }` で比べる。条件を渡し忘れると別の組織の行も当たる */
function matches(row: Record<string, unknown>, where: Where = {}): boolean {
  return Object.entries(where).every(([key, condition]) => {
    if (condition !== null && typeof condition === "object") {
      if ("not" in condition) return row[key] !== condition.not;
      if ("in" in condition && Array.isArray(condition.in)) return condition.in.includes(row[key]);
    }
    return row[key] === condition;
  });
}

const prismaError = (code: string) => Object.assign(new Error(code), { code });

type ProjectRow = {
  id: string;
  organizationId: string;
  clientId: string;
  name: string;
  summary: string;
  contactIds: string[];
  createdById: string | null;
  createdAt: Date;
  updatedAt: Date;
};

const CREATED_AT = new Date("2026-12-01T00:00:00Z");

/** 組織 org-a にクライアント 2 つ（A社・B社）と相手、組織 org-b に C社と相手を置いた偽の DB */
function createFakeDb() {
  const users = [{ id: "user-1", name: "山田", email: "yamada@example.com" }];
  const clients = [
    { id: "client-a", organizationId: "org-a", name: "A社" },
    { id: "client-b", organizationId: "org-a", name: "B社" },
    { id: "client-c", organizationId: "org-b", name: "C社" },
  ];
  const contacts = [
    {
      id: "contact-a1",
      organizationId: "org-a",
      clientId: "client-a",
      name: "鈴木",
      title: "部長",
      email: "s@a.example",
    },
    { id: "contact-a2", organizationId: "org-a", clientId: "client-a", name: "伊藤", title: null, email: null },
    { id: "contact-b1", organizationId: "org-a", clientId: "client-b", name: "佐藤", title: null, email: null },
    { id: "contact-c1", organizationId: "org-b", clientId: "client-c", name: "高橋", title: null, email: null },
  ];
  const projects: ProjectRow[] = [
    {
      id: "project-a",
      organizationId: "org-a",
      clientId: "client-a",
      name: "既存の案件",
      summary: "概要",
      contactIds: ["contact-a2", "contact-a1"],
      createdById: "user-1",
      createdAt: CREATED_AT,
      updatedAt: CREATED_AT,
    },
    {
      id: "project-c",
      organizationId: "org-b",
      clientId: "client-c",
      name: "別の組織の案件",
      summary: "",
      contactIds: ["contact-c1"],
      createdById: null,
      createdAt: CREATED_AT,
      updatedAt: CREATED_AT,
    },
  ];
  const sources = [
    {
      id: "source-2",
      organizationId: "org-a",
      projectId: "project-a",
      kind: "proposal",
      name: "提案書",
      body: "あいう",
    },
    { id: "source-1", organizationId: "org-a", projectId: "project-a", kind: "contract", name: "契約書", body: "😀" },
  ];
  let nextId = 1;

  const byName = <T extends { name: string }>(a: T, b: T) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
  const assertUnique = (clientId: string, name: string, exceptId?: string) => {
    if (projects.some((p) => p.clientId === clientId && p.name === name && p.id !== exceptId)) {
      throw prismaError("P2002");
    }
  };

  const db = {
    $transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) => fn(db)),
    client: {
      findFirst: vi.fn(async ({ where }: { where: Where }) => clients.find((c) => matches(c, where)) ?? null),
    },
    contact: {
      findMany: vi.fn(async ({ where }: { where: Where }) => contacts.filter((c) => matches(c, where))),
    },
    project: {
      findFirst: vi.fn(async ({ where }: { where: Where }) => {
        const project = projects.find((p) => matches(p, where));
        if (!project) return null;
        const client = clients.find((c) => c.id === project.clientId);
        return {
          ...project,
          client: client && { id: client.id, name: client.name },
          createdBy: users.find((u) => u.id === project.createdById) ?? null,
          contacts: contacts
            .filter((c) => project.contactIds.includes(c.id))
            .sort(byName)
            .map(({ id, name, title, email }) => ({ contact: { id, name, title, email } })),
          sources: sources
            .filter((s) => s.projectId === project.id)
            .sort(byName)
            .map(({ id, kind, name, body }) => ({ id, kind, name, body })),
        };
      }),
      create: vi.fn(
        async ({
          data,
        }: {
          data: Omit<ProjectRow, "id" | "contactIds" | "createdAt" | "updatedAt"> & {
            contacts: { create: { contactId: string }[] };
          };
        }) => {
          assertUnique(data.clientId, data.name);
          const { contacts: contactData, ...rest } = data;
          const row = {
            ...rest,
            id: `new-${nextId++}`,
            contactIds: contactData.create.map((c) => c.contactId),
            createdAt: new Date(),
            updatedAt: new Date(),
          };
          projects.push(row);
          return { id: row.id };
        },
      ),
      update: vi.fn(
        async ({
          where,
          data,
        }: {
          where: { id: string };
          data: Partial<ProjectRow> & { contacts: { deleteMany: object; create: { contactId: string }[] } };
        }) => {
          const row = projects.find((p) => p.id === where.id);
          if (!row) throw prismaError("P2025");
          const { contacts: contactData, ...rest } = data;
          assertUnique(rest.clientId ?? row.clientId, rest.name ?? row.name, row.id);
          Object.assign(row, rest, { contactIds: contactData.create.map((c) => c.contactId), updatedAt: new Date() });
          return { id: row.id };
        },
      ),
      delete: vi.fn(async ({ where }: { where: { id: string } }) => {
        if (sources.some((s) => s.projectId === where.id)) throw prismaError("P2003");
        const index = projects.findIndex((p) => p.id === where.id);
        if (index < 0) throw prismaError("P2025");
        projects.splice(index, 1);
        return { id: where.id };
      }),
    },
    source: {
      count: vi.fn(async ({ where }: { where: Where }) => sources.filter((s) => matches(s, where)).length),
    },
  };
  return { db: db as unknown as Db, fake: db, projects, sources };
}

const actorA: Actor = { organizationId: "org-a", userId: "user-2" };
const actorB: Actor = { organizationId: "org-b", userId: "user-3" };

function input(overrides: Partial<ProjectInput> = {}): ProjectInput {
  return { clientId: "client-a", name: "新しい案件", summary: "", contactIds: ["contact-a1"], ...overrides };
}

describe("checkProjectContacts", () => {
  it("選んだ相手がすべてそのクライアントのものなら true", () => {
    expect(
      checkProjectContacts(
        [
          { id: "1", clientId: "client-a" },
          { id: "2", clientId: "client-a" },
        ],
        "client-a",
      ),
    ).toBe(true);
  });

  it("相手が 0 人なら false", () => {
    expect(checkProjectContacts([], "client-a")).toBe(false);
  });

  it("別のクライアントの相手を含むと false", () => {
    expect(
      checkProjectContacts(
        [
          { id: "1", clientId: "client-a" },
          { id: "2", clientId: "client-b" },
        ],
        "client-a",
      ),
    ).toBe(false);
  });
});

describe("getProject", () => {
  it("相手（名前順）・資料（種類・名前・本文の文字数、名前順）・資料の件数と本文の合計を返す", async () => {
    const { db } = createFakeDb();
    const project = await getProject(db, "org-a", "project-a");
    expect(project).toEqual({
      id: "project-a",
      client: { id: "client-a", name: "A社" },
      name: "既存の案件",
      summary: "概要",
      contacts: [
        { id: "contact-a2", name: "伊藤", title: null, email: null },
        { id: "contact-a1", name: "鈴木", title: "部長", email: "s@a.example" },
      ],
      sources: [
        // 文字数は reply-draft と同じく JavaScript の文字列長（絵文字は 2）
        { id: "source-1", kind: "contract", name: "契約書", bodyLength: 2 },
        { id: "source-2", kind: "proposal", name: "提案書", bodyLength: 3 },
      ],
      sourcesTotalLength: 5,
      createdBy: { id: "user-1", name: "山田", email: "yamada@example.com" },
      createdAt: CREATED_AT,
      updatedAt: CREATED_AT,
    });
  });

  it("organizationId で絞る。別の組織の ID・存在しない ID では null", async () => {
    const { db, fake } = createFakeDb();
    expect(await getProject(db, "org-a", "project-c")).toBeNull();
    expect(await getProject(db, "org-b", "project-a")).toBeNull();
    expect(await getProject(db, "org-a", "missing")).toBeNull();
    expect(fake.project.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: "project-c", organizationId: "org-a" } }),
    );
  });

  it("作成者がいなければ createdBy は null", async () => {
    const { db } = createFakeDb();
    expect((await getProject(db, "org-b", "project-c"))?.createdBy).toBeNull();
  });
});

describe("createProject", () => {
  it("作成し、createdById に actor.userId を入れ、project_contact を作る", async () => {
    const { db, projects } = createFakeDb();
    const result = await createProject(
      db,
      actorA,
      input({ summary: "要約", contactIds: ["contact-a1", "contact-a2"] }),
    );
    expect(result).toEqual({ ok: true, id: "new-1" });
    expect(projects.find((p) => p.id === "new-1")).toMatchObject({
      organizationId: "org-a",
      clientId: "client-a",
      name: "新しい案件",
      summary: "要約",
      contactIds: ["contact-a1", "contact-a2"],
      createdById: "user-2",
    });
  });

  it("クライアントが同じ組織になければ not_found", async () => {
    const { db, projects } = createFakeDb();
    expect(await createProject(db, actorA, input({ clientId: "client-c", contactIds: ["contact-c1"] }))).toEqual({
      ok: false,
      reason: "not_found",
    });
    expect(await createProject(db, actorA, input({ clientId: "missing" }))).toEqual({
      ok: false,
      reason: "not_found",
    });
    expect(projects).toHaveLength(2);
  });

  it("相手が同じ組織になければ not_found", async () => {
    const { db } = createFakeDb();
    expect(await createProject(db, actorA, input({ contactIds: ["contact-a1", "contact-c1"] }))).toEqual({
      ok: false,
      reason: "not_found",
    });
    expect(await createProject(db, actorA, input({ contactIds: ["missing"] }))).toEqual({
      ok: false,
      reason: "not_found",
    });
  });

  it("相手が 0 人なら invalid（相手を 1 人以上選んでください）", async () => {
    const { db } = createFakeDb();
    expect(await createProject(db, actorA, input({ contactIds: [] }))).toEqual({
      ok: false,
      reason: "invalid",
      fieldErrors: { contactIds: REGISTRATION_MESSAGES.projectContactsRequired },
    });
    expect(REGISTRATION_MESSAGES.projectContactsRequired).toBe("相手を 1 人以上選んでください");
  });

  it("別のクライアントの相手を含むと invalid（選んだクライアントの相手を選んでください）", async () => {
    const { db, projects } = createFakeDb();
    expect(await createProject(db, actorA, input({ contactIds: ["contact-a1", "contact-b1"] }))).toEqual({
      ok: false,
      reason: "invalid",
      fieldErrors: { contactIds: "選んだクライアントの相手を選んでください" },
    });
    expect(projects).toHaveLength(2);
  });

  it("同じクライアントの同じ名前は duplicate（先の確認）", async () => {
    const { db, fake } = createFakeDb();
    expect(await createProject(db, actorA, input({ name: "既存の案件" }))).toEqual({
      ok: false,
      reason: "duplicate",
      fieldErrors: { name: "このクライアントに同じ名前の案件があります" },
    });
    expect(fake.project.create).not.toHaveBeenCalled();
  });

  it("同時に保存されて P2002 に当たっても duplicate", async () => {
    const { db, fake } = createFakeDb();
    fake.project.create.mockRejectedValueOnce(prismaError("P2002"));
    expect(await createProject(db, actorA, input())).toEqual({
      ok: false,
      reason: "duplicate",
      fieldErrors: { name: REGISTRATION_MESSAGES.duplicateProjectName },
    });
  });

  it("想定外のエラーはそのまま投げる", async () => {
    const { db, fake } = createFakeDb();
    fake.project.create.mockRejectedValueOnce(prismaError("P1001"));
    await expect(createProject(db, actorA, input())).rejects.toThrow("P1001");
  });

  it("別のクライアントなら同じ名前で作れる", async () => {
    const { db } = createFakeDb();
    expect(
      await createProject(db, actorA, input({ clientId: "client-b", name: "既存の案件", contactIds: ["contact-b1"] })),
    ).toEqual({ ok: true, id: "new-1" });
  });

  it("確かめと保存をトランザクションの中で行う", async () => {
    const { db, fake } = createFakeDb();
    await createProject(db, actorA, input());
    expect(fake.$transaction).toHaveBeenCalledTimes(1);
  });
});

describe("updateProject", () => {
  it("相手を入れ替えると project_contact が入れ替わり、createdById は変わらない", async () => {
    const { db, projects } = createFakeDb();
    const result = await updateProject(
      db,
      actorA,
      "project-a",
      input({ name: "改名した案件", summary: "新しい概要", contactIds: ["contact-a1"] }),
    );
    expect(result).toEqual({ ok: true, id: "project-a" });
    expect(projects.find((p) => p.id === "project-a")).toMatchObject({
      name: "改名した案件",
      summary: "新しい概要",
      contactIds: ["contact-a1"],
      createdById: "user-1",
    });
  });

  it("クライアントを変えると資料は付いたまま移る", async () => {
    const { db, projects, sources } = createFakeDb();
    const result = await updateProject(
      db,
      actorA,
      "project-a",
      input({ clientId: "client-b", name: "既存の案件", contactIds: ["contact-b1"] }),
    );
    expect(result).toEqual({ ok: true, id: "project-a" });
    expect(projects.find((p) => p.id === "project-a")).toMatchObject({
      clientId: "client-b",
      contactIds: ["contact-b1"],
    });
    expect(sources.filter((s) => s.projectId === "project-a")).toHaveLength(2);
  });

  it("クライアントを変えても相手を選び直さなければ invalid", async () => {
    const { db } = createFakeDb();
    expect(
      await updateProject(db, actorA, "project-a", input({ clientId: "client-b", contactIds: ["contact-a1"] })),
    ).toEqual({
      ok: false,
      reason: "invalid",
      fieldErrors: { contactIds: REGISTRATION_MESSAGES.projectContactsOtherClient },
    });
  });

  it("自分と同じ名前のままなら保存できる", async () => {
    const { db } = createFakeDb();
    expect(await updateProject(db, actorA, "project-a", input({ name: "既存の案件" }))).toEqual({
      ok: true,
      id: "project-a",
    });
  });

  it("同じクライアントのほかの案件と同じ名前は duplicate（先の確認と P2002）", async () => {
    const { db, fake, projects } = createFakeDb();
    projects.push({ ...projects[0], id: "project-a2", name: "もう 1 つの案件" });
    expect(await updateProject(db, actorA, "project-a", input({ name: "もう 1 つの案件" }))).toEqual({
      ok: false,
      reason: "duplicate",
      fieldErrors: { name: REGISTRATION_MESSAGES.duplicateProjectName },
    });

    fake.project.update.mockRejectedValueOnce(prismaError("P2002"));
    expect(await updateProject(db, actorA, "project-a", input({ name: "同時に付いた名前" }))).toEqual({
      ok: false,
      reason: "duplicate",
      fieldErrors: { name: REGISTRATION_MESSAGES.duplicateProjectName },
    });
  });

  it("別の組織の案件・存在しない案件は not_found", async () => {
    const { db, fake } = createFakeDb();
    expect(await updateProject(db, actorA, "project-c", input())).toEqual({ ok: false, reason: "not_found" });
    expect(await updateProject(db, actorB, "project-a", input())).toEqual({ ok: false, reason: "not_found" });
    expect(await updateProject(db, actorA, "missing", input())).toEqual({ ok: false, reason: "not_found" });
    expect(fake.project.update).not.toHaveBeenCalled();
  });

  it("クライアントか相手が同じ組織になければ not_found", async () => {
    const { db, fake } = createFakeDb();
    expect(
      await updateProject(db, actorA, "project-a", input({ clientId: "client-c", contactIds: ["contact-c1"] })),
    ).toEqual({ ok: false, reason: "not_found" });
    expect(await updateProject(db, actorA, "project-a", input({ contactIds: ["contact-c1"] }))).toEqual({
      ok: false,
      reason: "not_found",
    });
    expect(fake.project.update).not.toHaveBeenCalled();
  });
});

describe("deleteProject", () => {
  it("資料が残っていれば has_children（件数付き）", async () => {
    const { db, fake } = createFakeDb();
    expect(await deleteProject(db, "org-a", "project-a")).toEqual({
      ok: false,
      reason: "has_children",
      sourceCount: 2,
    });
    expect(fake.project.delete).not.toHaveBeenCalled();
  });

  it("確かめた後で資料が足されて P2003 に当たっても has_children", async () => {
    const { db, fake, sources } = createFakeDb();
    sources.splice(0);
    fake.source.count.mockResolvedValueOnce(0).mockResolvedValueOnce(1);
    fake.project.delete.mockRejectedValueOnce(prismaError("P2003"));
    expect(await deleteProject(db, "org-a", "project-a")).toEqual({
      ok: false,
      reason: "has_children",
      sourceCount: 1,
    });
  });

  it("想定外のエラーはそのまま投げる", async () => {
    const { db, fake, sources } = createFakeDb();
    sources.splice(0);
    fake.project.delete.mockRejectedValueOnce(prismaError("P1001"));
    await expect(deleteProject(db, "org-a", "project-a")).rejects.toThrow("P1001");
  });

  it("資料がなければ削除し、移り先のクライアントの ID を返す", async () => {
    const { db, projects, sources } = createFakeDb();
    sources.splice(0);
    expect(await deleteProject(db, "org-a", "project-a")).toEqual({ ok: true, clientId: "client-a" });
    expect(projects.map((p) => p.id)).toEqual(["project-c"]);
  });

  it("別の組織の案件・存在しない案件は not_found", async () => {
    const { db, fake, projects } = createFakeDb();
    expect(await deleteProject(db, "org-a", "project-c")).toEqual({ ok: false, reason: "not_found" });
    expect(await deleteProject(db, "org-a", "missing")).toEqual({ ok: false, reason: "not_found" });
    expect(fake.project.delete).not.toHaveBeenCalled();
    expect(projects).toHaveLength(2);
  });
});
