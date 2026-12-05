import { describe, expect, it, vi } from "vitest";
import { type InvitationAcceptanceDb, isSameEmail, loadInvitationForAcceptance } from "./accept";

type InvitationRow = {
  id: string;
  email: string;
  role: string;
  status: string;
  expiresAt: Date;
  inviterId: string;
  organization: { name: string; slug: string };
};

const now = new Date("2026-12-05T12:00:00.000Z");

function invitation(overrides: Partial<InvitationRow> = {}): InvitationRow {
  return {
    id: "inv-1",
    email: "new@example.com",
    role: "admin",
    status: "pending",
    expiresAt: new Date("2026-12-06T12:00:00.000Z"),
    inviterId: "user-owner",
    organization: { name: "サンプルチーム", slug: "sample-team" },
    ...overrides,
  };
}

/** where.id で探し、select に挙げた列だけを返す偽の DB（select の外の列が漏れないことも確かめる） */
function createFakeDb(rows: InvitationRow[]) {
  const findUnique = vi.fn(
    async (args: {
      where: { id: string };
      select: { email?: true; status?: true; expiresAt?: true; organization?: { select: { name: true } } };
    }) => {
      const row = rows.find((r) => r.id === args.where.id);
      if (!row) return null;
      const picked: Record<string, unknown> = {};
      for (const key of Object.keys(args.select) as (keyof typeof args.select)[]) {
        picked[key] = key === "organization" ? { name: row.organization.name } : row[key];
      }
      return picked;
    },
  );
  return { db: { invitation: { findUnique } } as unknown as InvitationAcceptanceDb, findUnique };
}

describe("loadInvitationForAcceptance", () => {
  it("保留中で期限内ならチーム名とメールアドレスだけを返す（招待した人・役割・id は返さない）", async () => {
    const { db } = createFakeDb([invitation()]);
    const result = await loadInvitationForAcceptance(db, "inv-1", now);
    expect(result).toStrictEqual({ status: "valid", organizationName: "サンプルチーム", email: "new@example.com" });
  });

  it("招待した人・役割を DB から読まない", async () => {
    const { db, findUnique } = createFakeDb([invitation()]);
    await loadInvitationForAcceptance(db, "inv-1", now);
    expect(findUnique).toHaveBeenCalledWith({
      where: { id: "inv-1" },
      select: { email: true, status: true, expiresAt: true, organization: { select: { name: true } } },
    });
  });

  it("存在しない id は unusable", async () => {
    const { db } = createFakeDb([invitation()]);
    expect(await loadInvitationForAcceptance(db, "missing", now)).toStrictEqual({ status: "unusable" });
  });

  it("空・空白だけの id は DB を読まずに unusable", async () => {
    const { db, findUnique } = createFakeDb([invitation()]);
    expect(await loadInvitationForAcceptance(db, "  ", now)).toStrictEqual({ status: "unusable" });
    expect(findUnique).not.toHaveBeenCalled();
  });

  it("期限ちょうどは unusable", async () => {
    const { db } = createFakeDb([invitation({ expiresAt: new Date(now) })]);
    expect(await loadInvitationForAcceptance(db, "inv-1", now)).toStrictEqual({ status: "unusable" });
  });

  it("期限の 1 ミリ秒前は valid", async () => {
    const { db } = createFakeDb([invitation({ expiresAt: new Date(now.getTime() + 1) })]);
    expect(await loadInvitationForAcceptance(db, "inv-1", now)).toMatchObject({ status: "valid" });
  });

  it("期限切れは unusable", async () => {
    const { db } = createFakeDb([invitation({ expiresAt: new Date(now.getTime() - 1) })]);
    expect(await loadInvitationForAcceptance(db, "inv-1", now)).toStrictEqual({ status: "unusable" });
  });

  it.each(["canceled", "accepted", "rejected"])("%s の招待は期限内でも unusable", async (status) => {
    const { db } = createFakeDb([invitation({ status })]);
    expect(await loadInvitationForAcceptance(db, "inv-1", now)).toStrictEqual({ status: "unusable" });
  });
});

describe("isSameEmail", () => {
  it("大文字・小文字と前後の空白を区別しない", () => {
    expect(isSameEmail("New@Example.com", " new@example.COM ")).toBe(true);
  });

  it("違うメールアドレスは false", () => {
    expect(isSameEmail("new@example.com", "member@example.com")).toBe(false);
  });
});
