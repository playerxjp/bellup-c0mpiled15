import { describe, expect, it, vi } from "vitest";
import { invitationPath, isOrganizationInvitation, loadPendingInvitations } from "./invitations";
import type { Db } from "./types";

type Row = {
  id: string;
  organizationId: string;
  email: string;
  role: string | null;
  status: string;
  expiresAt: Date;
  user: { name: string; email: string };
};

type Where = {
  id?: string;
  organizationId: string;
  status?: string;
  expiresAt?: { gt: Date };
};

const NOW = new Date("2026-12-05T03:00:00.000Z");

function row(id: string, overrides: Partial<Row> = {}): Row {
  return {
    id,
    organizationId: "org-1",
    email: `${id}@example.com`,
    role: "member",
    status: "pending",
    expiresAt: new Date(NOW.getTime() + 60 * 60 * 1000),
    user: { name: "招待した人", email: "inviter@example.com" },
    ...overrides,
  };
}

/** Prisma の where（id・organizationId・status・expiresAt.gt）を同じ意味で当てる偽の DB */
function createFakeDb(rows: Row[]) {
  const matches = (r: Row, where: Where) =>
    (where.id === undefined || r.id === where.id) &&
    r.organizationId === where.organizationId &&
    (where.status === undefined || r.status === where.status) &&
    (where.expiresAt === undefined || r.expiresAt.getTime() > where.expiresAt.gt.getTime());

  const findMany = vi.fn(async (args: { where: Where }) =>
    rows
      .filter((r) => matches(r, args.where))
      .sort((a, b) => a.expiresAt.getTime() - b.expiresAt.getTime() || (a.id < b.id ? -1 : 1)),
  );
  const findFirst = vi.fn(async (args: { where: Where }) => rows.find((r) => matches(r, args.where)) ?? null);
  return { db: { invitation: { findMany, findFirst } } as unknown as Db, findMany, findFirst };
}

describe("loadPendingInvitations", () => {
  it("期限ちょうどの招待は除き、1 ミリ秒前（期限まで 1 ミリ秒ある）の招待は残す", async () => {
    const { db } = createFakeDb([
      row("inv-at-expiry", { expiresAt: new Date(NOW.getTime()) }),
      row("inv-1ms-left", { expiresAt: new Date(NOW.getTime() + 1) }),
      row("inv-expired", { expiresAt: new Date(NOW.getTime() - 1) }),
    ]);

    const result = await loadPendingInvitations(db, "org-1", NOW);

    expect(result.map((invitation) => invitation.id)).toEqual(["inv-1ms-left"]);
  });

  it("DB には期限より後（gt: now）・保留中・いまの組織の条件で問い合わせる", async () => {
    const { db, findMany } = createFakeDb([]);
    await loadPendingInvitations(db, "org-1", NOW);
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { organizationId: "org-1", status: "pending", expiresAt: { gt: NOW } } }),
    );
  });

  it("取り消し済み・受け入れ済み・他の組織の招待は出さない", async () => {
    const { db } = createFakeDb([
      row("inv-pending"),
      row("inv-canceled", { status: "canceled" }),
      row("inv-accepted", { status: "accepted" }),
      row("inv-other-org", { organizationId: "org-other" }),
    ]);

    const result = await loadPendingInvitations(db, "org-1", NOW);

    expect(result.map((invitation) => invitation.id)).toEqual(["inv-pending"]);
  });

  it("メールアドレス・役割・期限・招待した人を返す。役割が無い・知らない値は member", async () => {
    const expiresAt = new Date(NOW.getTime() + 1000);
    const { db } = createFakeDb([
      row("inv-admin", { role: "admin", expiresAt }),
      row("inv-null", { role: null, expiresAt: new Date(expiresAt.getTime() + 1) }),
      row("inv-unknown", { role: "superuser", expiresAt: new Date(expiresAt.getTime() + 2) }),
    ]);

    const result = await loadPendingInvitations(db, "org-1", NOW);

    expect(result[0]).toEqual({
      id: "inv-admin",
      email: "inv-admin@example.com",
      role: "admin",
      expiresAt,
      inviter: { name: "招待した人", email: "inviter@example.com" },
    });
    expect(result.map((invitation) => invitation.role)).toEqual(["admin", "member", "member"]);
  });
});

describe("isOrganizationInvitation", () => {
  it("いまの組織の招待なら true、他の組織の招待・無い招待なら false", async () => {
    const { db } = createFakeDb([row("inv-1"), row("inv-other", { organizationId: "org-other" })]);
    expect(await isOrganizationInvitation(db, "org-1", "inv-1")).toBe(true);
    expect(await isOrganizationInvitation(db, "org-1", "inv-other")).toBe(false);
    expect(await isOrganizationInvitation(db, "org-1", "inv-missing")).toBe(false);
  });
});

describe("invitationPath", () => {
  it("/invite/<id> を返す", () => {
    expect(invitationPath("AbC123xyz")).toBe("/invite/AbC123xyz");
  });

  it("パスに使えない文字はエスケープする", () => {
    expect(invitationPath("a/b?c")).toBe("/invite/a%2Fb%3Fc");
  });
});
