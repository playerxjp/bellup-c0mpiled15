import { describe, expect, it, vi } from "vitest";
import { canSignUp, normalizeSignUpEmail, type SignUpGuardDb } from "./sign-up-guard";

type InvitationRow = { id: string; email: string; status: string; expiresAt: Date; organizationId: string };

const now = new Date("2026-12-05T12:00:00Z");
const later = new Date("2026-12-06T12:00:00Z");
const earlier = new Date("2026-12-04T12:00:00Z");

/** where の email（大文字・小文字を区別しない）・status・expiresAt.gt を見る偽の DB */
function createFakeDb(rows: InvitationRow[]) {
  const findFirst = vi.fn(
    async (args: {
      where: { email: { equals: string; mode: "insensitive" }; status: string; expiresAt: { gt: Date } };
    }) => {
      const row = rows.find(
        (invitation) =>
          invitation.email.toLowerCase() === args.where.email.equals.toLowerCase() &&
          invitation.status === args.where.status &&
          invitation.expiresAt.getTime() > args.where.expiresAt.gt.getTime(),
      );
      return row ? { id: row.id } : null;
    },
  );
  return { db: { invitation: { findFirst } } as unknown as SignUpGuardDb, findFirst };
}

function invitation(overrides: Partial<InvitationRow>): InvitationRow {
  return {
    id: "inv-1",
    email: "new@example.com",
    status: "pending",
    expiresAt: later,
    organizationId: "org-1",
    ...overrides,
  };
}

describe("canSignUp", () => {
  it("招待が無ければ false", async () => {
    const { db } = createFakeDb([]);
    expect(await canSignUp(db, "new@example.com", now)).toBe(false);
  });

  it("他のメールアドレスへの招待しか無ければ false", async () => {
    const { db } = createFakeDb([invitation({ email: "other@example.com" })]);
    expect(await canSignUp(db, "new@example.com", now)).toBe(false);
  });

  it("期限切れなら false", async () => {
    const { db } = createFakeDb([invitation({ expiresAt: earlier })]);
    expect(await canSignUp(db, "new@example.com", now)).toBe(false);
  });

  it("期限ちょうどなら false", async () => {
    const { db } = createFakeDb([invitation({ expiresAt: new Date(now) })]);
    expect(await canSignUp(db, "new@example.com", now)).toBe(false);
  });

  it.each(["canceled", "accepted", "rejected"])("%s の招待なら false", async (status) => {
    const { db } = createFakeDb([invitation({ status })]);
    expect(await canSignUp(db, "new@example.com", now)).toBe(false);
  });

  it("期限内の保留中の招待があれば true", async () => {
    const { db } = createFakeDb([invitation({})]);
    expect(await canSignUp(db, "new@example.com", now)).toBe(true);
  });

  it("大文字・前後に空白のあるメールアドレスでも true", async () => {
    const { db, findFirst } = createFakeDb([invitation({})]);
    expect(await canSignUp(db, "  New@Example.COM \n", now)).toBe(true);
    expect(findFirst).toHaveBeenCalledWith({
      where: {
        email: { equals: "new@example.com", mode: "insensitive" },
        status: "pending",
        expiresAt: { gt: now },
      },
      select: { id: true },
    });
  });

  it("どの組織の招待でもよい（取り消し済みと保留中が混ざっていても、保留中があれば true）", async () => {
    const { db } = createFakeDb([
      invitation({ id: "inv-1", status: "canceled", organizationId: "org-1" }),
      invitation({ id: "inv-2", organizationId: "org-2" }),
    ]);
    expect(await canSignUp(db, "new@example.com", now)).toBe(true);
  });

  it("空・空白だけなら DB を読まずに false", async () => {
    const { db, findFirst } = createFakeDb([invitation({ email: "" })]);
    expect(await canSignUp(db, "   ", now)).toBe(false);
    expect(findFirst).not.toHaveBeenCalled();
  });
});

describe("normalizeSignUpEmail", () => {
  it("前後の空白を除いて小文字にする", () => {
    expect(normalizeSignUpEmail("  A.B@Example.com\t")).toBe("a.b@example.com");
  });
});
