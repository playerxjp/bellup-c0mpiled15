import { describe, expect, it, vi } from "vitest";
import { resolveActiveOrganizationId } from "./organization";
import type { Db } from "./types";

type MemberRow = { id: string; userId: string; organizationId: string; createdAt: Date };

const members: MemberRow[] = [
  { id: "m-2", userId: "user-1", organizationId: "org-new", createdAt: new Date("2026-03-01") },
  { id: "m-1", userId: "user-1", organizationId: "org-old", createdAt: new Date("2026-01-01") },
  { id: "m-3", userId: "user-2", organizationId: "org-oldest", createdAt: new Date("2025-01-01") },
];

/** where の userId・organizationId と orderBy の createdAt を見る偽の DB */
function createFakeDb() {
  const findFirst = vi.fn(
    async (args: { where: { userId: string; organizationId?: string }; orderBy?: { createdAt?: "asc" }[] }) => {
      const rows = members.filter(
        (member) =>
          member.userId === args.where.userId &&
          (args.where.organizationId === undefined || member.organizationId === args.where.organizationId),
      );
      if (args.orderBy?.[0]?.createdAt === "asc") rows.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
      const row = rows[0];
      return row ? { organizationId: row.organizationId } : null;
    },
  );
  return { db: { member: { findFirst } } as unknown as Db, findFirst };
}

describe("resolveActiveOrganizationId", () => {
  it("activeOrganizationId に所属していればそれを使う", async () => {
    const { db } = createFakeDb();
    expect(
      await resolveActiveOrganizationId(db, { user: { id: "user-1" }, session: { activeOrganizationId: "org-new" } }),
    ).toBe("org-new");
  });

  it("activeOrganizationId に所属していなければ、最も古い所属を使う", async () => {
    const { db } = createFakeDb();
    expect(
      await resolveActiveOrganizationId(db, {
        user: { id: "user-1" },
        session: { activeOrganizationId: "org-oldest" },
      }),
    ).toBe("org-old");
  });

  it("activeOrganizationId がなければ、最も古い所属を使う", async () => {
    const { db, findFirst } = createFakeDb();
    expect(
      await resolveActiveOrganizationId(db, { user: { id: "user-1" }, session: { activeOrganizationId: null } }),
    ).toBe("org-old");
    expect(await resolveActiveOrganizationId(db, { user: { id: "user-1" }, session: {} })).toBe("org-old");
    expect(findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { userId: "user-1" }, orderBy: [{ createdAt: "asc" }, { id: "asc" }] }),
    );
  });

  it("所属がなければ null", async () => {
    const { db } = createFakeDb();
    expect(
      await resolveActiveOrganizationId(db, { user: { id: "user-9" }, session: { activeOrganizationId: "org-old" } }),
    ).toBeNull();
  });
});
