import { describe, expect, it, vi } from "vitest";
import { createClient, deleteClient, getClient, listClients, updateClient } from "./clients";
import { REGISTRATION_MESSAGES } from "./schema";
import type { Actor, Db } from "./types";

const ORG = "org-a";
const OTHER_ORG = "org-b";
const actor: Actor = { organizationId: ORG, userId: "user-1" };

function prismaError(code: string) {
  return Object.assign(new Error(code), { code });
}

/** `where` が自分の組織の `id` のときだけ `row` を返す findFirst */
function findInOrg<T>(id: string, row: T) {
  return vi.fn(async ({ where }: { where: { id?: string; organizationId: string } }) =>
    where.organizationId === ORG && where.id === id ? row : null,
  );
}

function fakeDb(client: Record<string, unknown>) {
  return { client } as unknown as Db;
}

const duplicateName = {
  ok: false,
  reason: "duplicate",
  fieldErrors: { name: REGISTRATION_MESSAGES.duplicateClientName },
};

describe("listClients", () => {
  it("自分の組織だけを名前順に読み、相手と案件の件数を返す", async () => {
    const findMany = vi.fn(async () => [
      { id: "c1", name: "A社", _count: { contacts: 2, projects: 1 } },
      { id: "c2", name: "B社", _count: { contacts: 0, projects: 0 } },
    ]);
    const result = await listClients(fakeDb({ findMany }), ORG);

    expect(result).toEqual([
      { id: "c1", name: "A社", contactCount: 2, projectCount: 1 },
      { id: "c2", name: "B社", contactCount: 0, projectCount: 0 },
    ]);
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { organizationId: ORG }, orderBy: { name: "asc" } }),
    );
  });
});

describe("getClient", () => {
  const row = {
    id: "c1",
    name: "A社",
    createdBy: { id: "user-1", name: "山田", email: "yamada@example.com" },
    createdAt: new Date("2026-12-01T00:00:00Z"),
    updatedAt: new Date("2026-12-02T00:00:00Z"),
    contacts: [{ id: "p1", name: "佐藤", title: null, email: "sato@example.com" }],
    projects: [{ id: "pr1", name: "導入", _count: { sources: 3 } }],
  };

  it("自分の組織のクライアントを、相手と案件（資料の件数付き）と一緒に返す", async () => {
    const findFirst = findInOrg("c1", row);
    expect(await getClient(fakeDb({ findFirst }), ORG, "c1")).toEqual({
      id: "c1",
      name: "A社",
      createdBy: row.createdBy,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      contacts: row.contacts,
      projects: [{ id: "pr1", name: "導入", sourceCount: 3 }],
    });
    const select = findFirst.mock.calls[0]?.[0] as unknown as {
      select: { contacts: { orderBy: unknown }; projects: { orderBy: unknown } };
    };
    expect(select.select.contacts.orderBy).toEqual({ name: "asc" });
    expect(select.select.projects.orderBy).toEqual({ name: "asc" });
  });

  it("別の組織の ID なら null", async () => {
    expect(await getClient(fakeDb({ findFirst: findInOrg("c1", row) }), OTHER_ORG, "c1")).toBeNull();
  });

  it("存在しない ID なら null", async () => {
    expect(await getClient(fakeDb({ findFirst: findInOrg("c1", row) }), ORG, "missing")).toBeNull();
  });
});

describe("createClient", () => {
  it("createdById に actor.userId を入れて作る", async () => {
    const findFirst = vi.fn(async () => null);
    const create = vi.fn(async () => ({ id: "c-new" }));
    expect(await createClient(fakeDb({ findFirst, create }), actor, { name: "A社" })).toEqual({
      ok: true,
      id: "c-new",
    });
    expect(findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { organizationId: ORG, name: "A社" } }));
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({ data: { organizationId: ORG, name: "A社", createdById: "user-1" } }),
    );
  });

  it("同じ組織に同じ名前があれば duplicate で、作らない", async () => {
    const findFirst = vi.fn(async () => ({ id: "c1" }));
    const create = vi.fn();
    expect(await createClient(fakeDb({ findFirst, create }), actor, { name: "A社" })).toEqual(duplicateName);
    expect(create).not.toHaveBeenCalled();
  });

  it("先の確認を通った後に一意制約（P2002）に当たっても duplicate", async () => {
    const findFirst = vi.fn(async () => null);
    const create = vi.fn(async () => {
      throw prismaError("P2002");
    });
    expect(await createClient(fakeDb({ findFirst, create }), actor, { name: "A社" })).toEqual(duplicateName);
  });

  it("別の組織に同じ名前があっても作れる（同じ組織の中だけで確かめる）", async () => {
    // 別の組織の「A社」は org-b にだけある
    const findFirst = vi.fn(async ({ where }: { where: { organizationId: string; name: string } }) =>
      where.organizationId === OTHER_ORG && where.name === "A社" ? { id: "c-other" } : null,
    );
    const create = vi.fn(async () => ({ id: "c-new" }));
    expect(await createClient(fakeDb({ findFirst, create }), actor, { name: "A社" })).toEqual({
      ok: true,
      id: "c-new",
    });
  });

  it("P2002 以外のエラーはそのまま投げる", async () => {
    const findFirst = vi.fn(async () => null);
    const create = vi.fn(async () => {
      throw new Error("boom");
    });
    await expect(createClient(fakeDb({ findFirst, create }), actor, { name: "A社" })).rejects.toThrow("boom");
  });
});

describe("updateClient", () => {
  it("名前だけを変え、createdById は変えない", async () => {
    const findFirst = vi.fn(async ({ where }: { where: { id?: string; organizationId: string } }) =>
      where.id === "c1" && where.organizationId === ORG ? { id: "c1" } : null,
    );
    const update = vi.fn(async () => ({ id: "c1" }));
    expect(await updateClient(fakeDb({ findFirst, update }), actor, "c1", { name: "A社（新）" })).toEqual({
      ok: true,
      id: "c1",
    });
    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: "c1", organizationId: ORG }, data: { name: "A社（新）" } }),
    );
    // 重複の確認では自分を除く
    expect(findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { organizationId: ORG, name: "A社（新）", NOT: { id: "c1" } } }),
    );
  });

  it("別の組織の ID なら not_found で、変えない", async () => {
    const update = vi.fn();
    const result = await updateClient(
      fakeDb({ findFirst: findInOrg("c1", { id: "c1" }), update }),
      { organizationId: OTHER_ORG, userId: "user-2" },
      "c1",
      { name: "X" },
    );
    expect(result).toEqual({ ok: false, reason: "not_found" });
    expect(update).not.toHaveBeenCalled();
  });

  it("同じ組織のほかのクライアントと同じ名前なら duplicate", async () => {
    const findFirst = vi.fn(async ({ where }: { where: { id?: string; NOT?: unknown } }) =>
      where.NOT ? { id: "c2" } : { id: "c1" },
    );
    const update = vi.fn();
    expect(await updateClient(fakeDb({ findFirst, update }), actor, "c1", { name: "B社" })).toEqual(duplicateName);
    expect(update).not.toHaveBeenCalled();
  });

  it("先の確認を通った後に一意制約（P2002）に当たっても duplicate", async () => {
    const findFirst = vi.fn(async ({ where }: { where: { NOT?: unknown } }) => (where.NOT ? null : { id: "c1" }));
    const update = vi.fn(async () => {
      throw prismaError("P2002");
    });
    expect(await updateClient(fakeDb({ findFirst, update }), actor, "c1", { name: "B社" })).toEqual(duplicateName);
  });
});

describe("deleteClient", () => {
  function counted(contacts: number, projects: number) {
    return findInOrg("c1", { _count: { contacts, projects } });
  }

  it("相手も案件も残っていなければ削除する", async () => {
    const del = vi.fn(async () => ({ id: "c1" }));
    expect(await deleteClient(fakeDb({ findFirst: counted(0, 0), delete: del }), ORG, "c1")).toEqual({ ok: true });
    expect(del).toHaveBeenCalledWith(expect.objectContaining({ where: { id: "c1", organizationId: ORG } }));
  });

  it.each([
    [1, 0],
    [0, 1],
    [2, 3],
  ])("相手 %i 人・案件 %i 件が残っていれば has_children（件数付き）で、削除しない", async (contacts, projects) => {
    const del = vi.fn();
    expect(await deleteClient(fakeDb({ findFirst: counted(contacts, projects), delete: del }), ORG, "c1")).toEqual({
      ok: false,
      reason: "has_children",
      contactCount: contacts,
      projectCount: projects,
    });
    expect(del).not.toHaveBeenCalled();
  });

  it("確かめた後に配下が足されて外部キー制約（P2003）に当たっても has_children（数え直した件数）", async () => {
    const findFirst = vi
      .fn()
      .mockResolvedValueOnce({ _count: { contacts: 0, projects: 0 } })
      .mockResolvedValueOnce({ _count: { contacts: 1, projects: 0 } });
    const del = vi.fn(async () => {
      throw prismaError("P2003");
    });
    expect(await deleteClient(fakeDb({ findFirst, delete: del }), ORG, "c1")).toEqual({
      ok: false,
      reason: "has_children",
      contactCount: 1,
      projectCount: 0,
    });
  });

  it("P2003 以外のエラーはそのまま投げる", async () => {
    const del = vi.fn(async () => {
      throw new Error("boom");
    });
    await expect(deleteClient(fakeDb({ findFirst: counted(0, 0), delete: del }), ORG, "c1")).rejects.toThrow("boom");
  });

  it("別の組織の ID なら not_found で、削除しない", async () => {
    const del = vi.fn();
    expect(await deleteClient(fakeDb({ findFirst: counted(0, 0), delete: del }), OTHER_ORG, "c1")).toEqual({
      ok: false,
      reason: "not_found",
    });
    expect(del).not.toHaveBeenCalled();
  });
});
