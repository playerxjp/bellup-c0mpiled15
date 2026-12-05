import { describe, expect, it, vi } from "vitest";
import { createContact, deleteContact, getContact, listContactsOfClient, updateContact } from "./contacts";
import { type ContactInput, contactInputSchema, REGISTRATION_MESSAGES } from "./schema";
import type { Actor, Db } from "./types";

const ORG = "org-a";
const OTHER_ORG = "org-b";
const actor: Actor = { organizationId: ORG, userId: "user-1" };
const otherActor: Actor = { organizationId: OTHER_ORG, userId: "user-2" };

function prismaError(code: string) {
  return Object.assign(new Error(code), { code });
}

type Where = { id?: string; organizationId?: string; email?: unknown; NOT?: unknown; clientId?: string };
type FindArgs = { where: Where };

/**
 * 偽の DB。`$transaction` はコールバックに自分自身を渡し、渡されたオプションを `transactionOptions` に残す。
 * クライアントは org-a の client-1・client-2 だけがある。
 */
function fakeDb(contact: Record<string, unknown>) {
  const clientFindFirst = vi.fn(async ({ where }: FindArgs) =>
    where.organizationId === ORG && (where.id === "client-1" || where.id === "client-2") ? { id: where.id } : null,
  );
  const transactionOptions: unknown[] = [];
  const db: Record<string, unknown> = { client: { findFirst: clientFindFirst }, contact };
  db.$transaction = vi.fn(async (fn: (tx: unknown) => Promise<unknown>, options?: unknown) => {
    transactionOptions.push(options);
    return fn(db);
  });
  return { db: db as unknown as Db, clientFindFirst, transactionOptions };
}

const input: ContactInput = {
  clientId: "client-1",
  name: "佐藤 一郎",
  title: "情報システム担当者",
  email: "sato@example.com",
};

const duplicateEmail = {
  ok: false,
  reason: "duplicate",
  fieldErrors: { email: REGISTRATION_MESSAGES.duplicateContactEmail },
};

describe("getContact", () => {
  const row = {
    id: "contact-1",
    client: { id: "client-1", name: "A社" },
    name: "佐藤 一郎",
    title: null,
    email: "sato@example.com",
    createdBy: null,
    createdAt: new Date("2026-12-01T00:00:00Z"),
    updatedAt: new Date("2026-12-02T00:00:00Z"),
    projects: [{ project: { id: "pr1", name: "導入" } }, { project: { id: "pr2", name: "保守" } }],
  };
  const findFirst = vi.fn(async ({ where }: FindArgs) =>
    where.organizationId === ORG && where.id === "contact-1" ? row : null,
  );

  it("クライアントと入っている案件と一緒に返す", async () => {
    const { db } = fakeDb({ findFirst });
    expect(await getContact(db, ORG, "contact-1")).toEqual({
      id: "contact-1",
      client: { id: "client-1", name: "A社" },
      name: "佐藤 一郎",
      title: null,
      email: "sato@example.com",
      createdBy: null,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      projects: [
        { id: "pr1", name: "導入" },
        { id: "pr2", name: "保守" },
      ],
    });
  });

  it("別の組織の ID なら null", async () => {
    const { db } = fakeDb({ findFirst });
    expect(await getContact(db, OTHER_ORG, "contact-1")).toBeNull();
  });
});

describe("listContactsOfClient", () => {
  it("同じ組織・同じクライアントの相手だけを名前順に読む", async () => {
    const rows = [{ id: "contact-1", name: "佐藤", title: null, email: null }];
    const findMany = vi.fn(async () => rows);
    const { db } = fakeDb({ findMany });
    expect(await listContactsOfClient(db, ORG, "client-1")).toEqual(rows);
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { organizationId: ORG, clientId: "client-1" }, orderBy: { name: "asc" } }),
    );
  });
});

describe("createContact", () => {
  it("createdById に actor.userId を入れて作る", async () => {
    const create = vi.fn(async () => ({ id: "contact-new" }));
    const { db } = fakeDb({ findFirst: vi.fn(async () => null), create });
    expect(await createContact(db, actor, input)).toEqual({ ok: true, id: "contact-new" });
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: {
          organizationId: ORG,
          clientId: "client-1",
          name: "佐藤 一郎",
          title: "情報システム担当者",
          email: "sato@example.com",
          createdById: "user-1",
        },
      }),
    );
  });

  it("クライアントが同じ組織になければ not_found で、作らない", async () => {
    const create = vi.fn();
    const { db } = fakeDb({ findFirst: vi.fn(async () => null), create });
    expect(await createContact(db, otherActor, input)).toEqual({ ok: false, reason: "not_found" });
    expect(await createContact(db, actor, { ...input, clientId: "client-missing" })).toEqual({
      ok: false,
      reason: "not_found",
    });
    expect(create).not.toHaveBeenCalled();
  });

  it("同じ組織に同じメールアドレスの相手がいれば、大文字で入れても duplicate", async () => {
    const findFirst = vi.fn(async ({ where }: FindArgs) => (where.organizationId === ORG ? { id: "contact-1" } : null));
    const create = vi.fn();
    const { db } = fakeDb({ findFirst, create });
    const parsed = contactInputSchema.parse({ ...input, email: " Sato@Example.COM " });

    expect(await createContact(db, actor, parsed)).toEqual(duplicateEmail);
    expect(findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { organizationId: ORG, email: { equals: "sato@example.com", mode: "insensitive" } },
      }),
    );
    expect(create).not.toHaveBeenCalled();
  });

  it("先の確認を通った後に一意制約（P2002）に当たっても duplicate", async () => {
    const create = vi.fn(async () => {
      throw prismaError("P2002");
    });
    const { db } = fakeDb({ findFirst: vi.fn(async () => null), create });
    expect(await createContact(db, actor, input)).toEqual(duplicateEmail);
  });

  it("メールアドレスのない同姓同名は作れる（メールアドレスでだけ確かめる）", async () => {
    const findFirst = vi.fn();
    const create = vi.fn(async () => ({ id: "contact-new" }));
    const { db } = fakeDb({ findFirst, create });
    expect(await createContact(db, actor, { ...input, email: null })).toEqual({ ok: true, id: "contact-new" });
    expect(findFirst).not.toHaveBeenCalled();
  });

  it("別の組織に同じメールアドレスがあっても作れる", async () => {
    // 同じメールアドレスの相手は org-b にだけいる
    const findFirst = vi.fn(async ({ where }: FindArgs) =>
      where.organizationId === OTHER_ORG ? { id: "contact-other" } : null,
    );
    const create = vi.fn(async () => ({ id: "contact-new" }));
    const { db } = fakeDb({ findFirst, create });
    expect(await createContact(db, actor, input)).toEqual({ ok: true, id: "contact-new" });
  });

  it("P2002 以外のエラーはそのまま投げる", async () => {
    const create = vi.fn(async () => {
      throw new Error("boom");
    });
    const { db } = fakeDb({ findFirst: vi.fn(async () => null), create });
    await expect(createContact(db, actor, input)).rejects.toThrow("boom");
  });
});

describe("updateContact", () => {
  /** contact-1（org-a、client-1、案件 projectCount 件）。メールアドレスの重複は duplicateWith があるときだけ */
  function contactTable({ projectCount = 0, duplicateWith }: { projectCount?: number; duplicateWith?: string } = {}) {
    return {
      findFirst: vi.fn(async ({ where }: FindArgs) => {
        if (where.email !== undefined) return duplicateWith ? { id: duplicateWith } : null;
        return where.organizationId === ORG && where.id === "contact-1"
          ? { clientId: "client-1", _count: { projects: projectCount } }
          : null;
      }),
      update: vi.fn(async () => ({ id: "contact-1" })),
    };
  }

  it("名前・立場・メールアドレスを変え、createdById は変えない", async () => {
    const contact = contactTable({ projectCount: 2 });
    const { db } = fakeDb(contact);
    const next = { ...input, name: "佐藤 二郎", title: null, email: "jiro@example.com" };
    expect(await updateContact(db, actor, "contact-1", next)).toEqual({ ok: true, id: "contact-1" });
    expect(contact.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "contact-1", organizationId: ORG },
        data: { clientId: "client-1", name: "佐藤 二郎", title: null, email: "jiro@example.com" },
      }),
    );
    // 重複の確認では自分を除く
    expect(contact.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          organizationId: ORG,
          email: { equals: "jiro@example.com", mode: "insensitive" },
          NOT: { id: "contact-1" },
        },
      }),
    );
  });

  it("案件に入っていなければクライアントを変えられる", async () => {
    const contact = contactTable({ projectCount: 0 });
    const { db } = fakeDb(contact);
    expect(await updateContact(db, actor, "contact-1", { ...input, clientId: "client-2" })).toEqual({
      ok: true,
      id: "contact-1",
    });
    expect(contact.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ clientId: "client-2" }) }),
    );
  });

  it("案件に入っている相手のクライアントを変えようとすると contact_in_projects で、変えない", async () => {
    const contact = contactTable({ projectCount: 1 });
    const { db } = fakeDb(contact);
    expect(await updateContact(db, actor, "contact-1", { ...input, clientId: "client-2" })).toEqual({
      ok: false,
      reason: "contact_in_projects",
      fieldErrors: { clientId: REGISTRATION_MESSAGES.contactInProjects },
    });
    expect(contact.update).not.toHaveBeenCalled();
  });

  it("移す先のクライアントが同じ組織になければ not_found", async () => {
    const contact = contactTable();
    const { db } = fakeDb(contact);
    expect(await updateContact(db, actor, "contact-1", { ...input, clientId: "client-other-org" })).toEqual({
      ok: false,
      reason: "not_found",
    });
    expect(contact.update).not.toHaveBeenCalled();
  });

  it("別の組織の ID なら not_found で、変えない", async () => {
    const contact = contactTable();
    const { db } = fakeDb(contact);
    expect(await updateContact(db, otherActor, "contact-1", input)).toEqual({ ok: false, reason: "not_found" });
    expect(contact.update).not.toHaveBeenCalled();
  });

  it("同じ組織のほかの相手と同じメールアドレスなら duplicate", async () => {
    const contact = contactTable({ duplicateWith: "contact-2" });
    const { db } = fakeDb(contact);
    expect(await updateContact(db, actor, "contact-1", input)).toEqual(duplicateEmail);
    expect(contact.update).not.toHaveBeenCalled();
  });

  it("先の確認を通った後に一意制約（P2002）に当たっても duplicate", async () => {
    const contact = contactTable();
    contact.update.mockRejectedValueOnce(prismaError("P2002"));
    const { db } = fakeDb(contact);
    expect(await updateContact(db, actor, "contact-1", input)).toEqual(duplicateEmail);
  });
});

describe("deleteContact", () => {
  function contactTable(projects: { name: string; contacts: number }[]) {
    return {
      findFirst: vi.fn(async ({ where }: FindArgs) =>
        where.organizationId === ORG && where.id === "contact-1"
          ? {
              clientId: "client-1",
              projects: projects.map((project) => ({
                project: { name: project.name, _count: { contacts: project.contacts } },
              })),
            }
          : null,
      ),
      delete: vi.fn(async () => ({ id: "contact-1" })),
    };
  }

  it("この相手しかいない案件がなければ削除し、移り先の clientId を返す", async () => {
    const contact = contactTable([{ name: "導入", contacts: 2 }]);
    const { db, transactionOptions } = fakeDb(contact);
    expect(await deleteContact(db, ORG, "contact-1")).toEqual({ ok: true, clientId: "client-1" });
    // 相手の行だけを消す（project_contact の行は onDelete: Cascade で消え、案件は消さない）
    expect(contact.delete).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: "contact-1", organizationId: ORG } }),
    );
    expect(Object.keys(db)).not.toContain("project");
    expect(transactionOptions).toEqual([{ isolationLevel: "Serializable" }]);
  });

  it("この相手しかいない案件があれば last_contact_of_project（案件名の一覧付き）で、削除しない", async () => {
    const contact = contactTable([
      { name: "保守", contacts: 1 },
      { name: "導入", contacts: 3 },
      { name: "追加開発", contacts: 1 },
    ]);
    const { db, transactionOptions } = fakeDb(contact);
    expect(await deleteContact(db, ORG, "contact-1")).toEqual({
      ok: false,
      reason: "last_contact_of_project",
      projectNames: ["保守", "追加開発"],
    });
    expect(contact.delete).not.toHaveBeenCalled();
    expect(transactionOptions).toEqual([{ isolationLevel: "Serializable" }]);
    // 案件は名前順に読む
    expect(contact.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        select: expect.objectContaining({
          projects: expect.objectContaining({ orderBy: { project: { name: "asc" } } }),
        }),
      }),
    );
  });

  it("別の組織の ID なら not_found で、削除しない", async () => {
    const contact = contactTable([]);
    const { db } = fakeDb(contact);
    expect(await deleteContact(db, OTHER_ORG, "contact-1")).toEqual({ ok: false, reason: "not_found" });
    expect(contact.delete).not.toHaveBeenCalled();
  });

  it("直列化の失敗（P2034）はそのまま投げる", async () => {
    const contact = contactTable([]);
    contact.delete.mockRejectedValueOnce(prismaError("P2034"));
    const { db } = fakeDb(contact);
    await expect(deleteContact(db, ORG, "contact-1")).rejects.toThrow("P2034");
  });
});
