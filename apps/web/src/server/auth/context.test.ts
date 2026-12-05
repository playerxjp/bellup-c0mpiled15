import { beforeEach, describe, expect, it, vi } from "vitest";

// セッション・DB・redirect・notFound は差し替える。いまの組織の決め方（resolveActiveOrganizationId）は本物を使う
type MemberRow = { id: string; userId: string; organizationId: string; role: string; createdAt: Date };

const mocks = vi.hoisted(() => {
  class AuthorizationError extends Error {
    constructor(readonly reason: "unauthenticated" | "forbidden") {
      super(reason);
    }
  }
  const state = { members: [] as MemberRow[] };
  /** where の userId・organizationId と orderBy の createdAt を見る偽の member の表 */
  const findFirst = vi.fn(
    async (args: {
      where: { userId: string; organizationId?: string };
      orderBy?: { createdAt?: "asc" }[];
      select?: Record<string, boolean>;
    }) => {
      const rows = state.members.filter(
        (member) =>
          member.userId === args.where.userId &&
          (args.where.organizationId === undefined || member.organizationId === args.where.organizationId),
      );
      if (args.orderBy?.[0]?.createdAt === "asc") rows.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
      return rows[0] ?? null;
    },
  );
  return {
    AuthorizationError,
    state,
    findFirst,
    requireSession: vi.fn(),
    redirect: vi.fn((url: string) => {
      throw new Error(`NEXT_REDIRECT ${url}`);
    }),
    notFound: vi.fn(() => {
      throw new Error("NEXT_NOT_FOUND");
    }),
  };
});

vi.mock("./guard", () => ({ AuthorizationError: mocks.AuthorizationError, requireSession: mocks.requireSession }));
vi.mock("@/server/db", () => ({ prisma: { member: { findFirst: mocks.findFirst } } }));
// Vitest には `@/` の別名が無いので、本物を相対パスで読み込んで差し替える
vi.mock("@/features/reply-draft/organization", () => import("../../features/reply-draft/organization"));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect, notFound: mocks.notFound }));

const { ADMIN_ROLES, loadActiveMembership, requireActiveRole, requireAdminPage, requireMemberPage } = await import(
  "./context"
);

function sessionFor(userId: string, activeOrganizationId: string | null = null) {
  return { user: { id: userId, email: `${userId}@example.com` }, session: { activeOrganizationId } };
}

function member(userId: string, organizationId: string, role: string, createdAt: string): MemberRow {
  return { id: `${userId}-${organizationId}`, userId, organizationId, role, createdAt: new Date(createdAt) };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.state.members = [
    member("owner", "org-1", "owner", "2026-01-01"),
    member("admin", "org-1", "admin", "2026-01-02"),
    member("member", "org-1", "member", "2026-01-03"),
    // 2 つの組織に所属し、役割が違う人
    member("both", "org-old", "member", "2026-01-01"),
    member("both", "org-new", "admin", "2026-03-01"),
    member("odd", "org-1", "guest", "2026-01-01"),
  ];
});

describe("ADMIN_ROLES", () => {
  it("owner と admin", () => {
    expect(ADMIN_ROLES).toEqual(["owner", "admin"]);
  });
});

describe("loadActiveMembership", () => {
  it("いまの組織の役割を返す", async () => {
    mocks.requireSession.mockResolvedValue(sessionFor("admin", "org-1"));
    expect(await loadActiveMembership()).toEqual({
      userId: "admin",
      email: "admin@example.com",
      organizationId: "org-1",
      role: "admin",
    });
  });

  it("activeOrganizationId の組織の役割を使う", async () => {
    mocks.requireSession.mockResolvedValue(sessionFor("both", "org-new"));
    expect(await loadActiveMembership()).toMatchObject({ organizationId: "org-new", role: "admin" });
  });

  it("activeOrganizationId が無ければ、最も古い所属の役割を使う", async () => {
    mocks.requireSession.mockResolvedValue(sessionFor("both", null));
    expect(await loadActiveMembership()).toMatchObject({ organizationId: "org-old", role: "member" });
  });

  it("activeOrganizationId に所属していなければ、最も古い所属の役割を使う", async () => {
    mocks.requireSession.mockResolvedValue(sessionFor("both", "org-1"));
    expect(await loadActiveMembership()).toMatchObject({ organizationId: "org-old", role: "member" });
  });

  it("所属が無ければ null", async () => {
    mocks.requireSession.mockResolvedValue(sessionFor("nobody", "org-1"));
    expect(await loadActiveMembership()).toBeNull();
  });

  it("役割が owner・admin・member のどれでもなければ null", async () => {
    mocks.requireSession.mockResolvedValue(sessionFor("odd", "org-1"));
    expect(await loadActiveMembership()).toBeNull();
  });

  it("未ログインなら unauthenticated を投げ、DB を読まない", async () => {
    mocks.requireSession.mockRejectedValue(new mocks.AuthorizationError("unauthenticated"));
    await expect(loadActiveMembership()).rejects.toMatchObject({ reason: "unauthenticated" });
    expect(mocks.findFirst).not.toHaveBeenCalled();
  });

  it("毎回 DB を読む（役割を変えた直後から効く）", async () => {
    mocks.requireSession.mockResolvedValue(sessionFor("admin", "org-1"));
    expect(await loadActiveMembership()).toMatchObject({ role: "admin" });
    mocks.state.members = mocks.state.members.map((row) => (row.userId === "admin" ? { ...row, role: "member" } : row));
    expect(await loadActiveMembership()).toMatchObject({ role: "member" });
  });
});

describe("requireActiveRole", () => {
  it.each(["owner", "admin"])('["owner","admin"] は %s を通す', async (userId) => {
    mocks.requireSession.mockResolvedValue(sessionFor(userId, "org-1"));
    expect(await requireActiveRole(["owner", "admin"])).toMatchObject({ role: userId, organizationId: "org-1" });
  });

  it('["owner","admin"] は member で forbidden を投げる', async () => {
    mocks.requireSession.mockResolvedValue(sessionFor("member", "org-1"));
    await expect(requireActiveRole(["owner", "admin"])).rejects.toMatchObject({ reason: "forbidden" });
  });

  it("所属が無ければ forbidden を投げる", async () => {
    mocks.requireSession.mockResolvedValue(sessionFor("nobody"));
    await expect(requireActiveRole(["owner", "admin", "member"])).rejects.toMatchObject({ reason: "forbidden" });
  });

  it("未ログインなら unauthenticated を投げる（redirect しない）", async () => {
    mocks.requireSession.mockRejectedValue(new mocks.AuthorizationError("unauthenticated"));
    await expect(requireActiveRole(["owner", "admin"])).rejects.toMatchObject({ reason: "unauthenticated" });
    expect(mocks.redirect).not.toHaveBeenCalled();
  });

  it("いまの組織の役割で判定する（他の組織の admin でも、いまの組織で member なら拒む）", async () => {
    mocks.requireSession.mockResolvedValue(sessionFor("both", null));
    await expect(requireActiveRole(["owner", "admin"])).rejects.toMatchObject({ reason: "forbidden" });
  });
});

describe("requireAdminPage", () => {
  it.each(["owner", "admin"])("%s には ActiveMembership を返す", async (userId) => {
    mocks.requireSession.mockResolvedValue(sessionFor(userId, "org-1"));
    expect(await requireAdminPage("/admin/members")).toEqual({
      userId,
      email: `${userId}@example.com`,
      organizationId: "org-1",
      role: userId,
    });
    expect(mocks.notFound).not.toHaveBeenCalled();
  });

  it("member なら notFound() を呼ぶ", async () => {
    mocks.requireSession.mockResolvedValue(sessionFor("member", "org-1"));
    await expect(requireAdminPage("/admin/members")).rejects.toThrow("NEXT_NOT_FOUND");
    expect(mocks.notFound).toHaveBeenCalledTimes(1);
  });

  it("所属が無ければ notFound() を呼ぶ", async () => {
    mocks.requireSession.mockResolvedValue(sessionFor("nobody"));
    await expect(requireAdminPage("/admin/members")).rejects.toThrow("NEXT_NOT_FOUND");
    expect(mocks.notFound).toHaveBeenCalledTimes(1);
  });

  it("未ログインなら /login?next=<pathname> に redirect する", async () => {
    mocks.requireSession.mockRejectedValue(new mocks.AuthorizationError("unauthenticated"));
    await expect(requireAdminPage("/admin/members")).rejects.toThrow("NEXT_REDIRECT");
    expect(mocks.redirect).toHaveBeenCalledWith("/login?next=/admin/members");
    expect(mocks.notFound).not.toHaveBeenCalled();
  });

  it("next の / 以外の記号は符号化する", async () => {
    mocks.requireSession.mockRejectedValue(new mocks.AuthorizationError("unauthenticated"));
    await expect(requireAdminPage("/admin/usage?days=7")).rejects.toThrow("NEXT_REDIRECT");
    expect(mocks.redirect).toHaveBeenCalledWith("/login?next=/admin/usage%3Fdays%3D7");
  });

  it("想定外の例外はそのまま投げる", async () => {
    mocks.requireSession.mockRejectedValue(new Error("db down"));
    await expect(requireAdminPage("/admin/members")).rejects.toThrow("db down");
    expect(mocks.redirect).not.toHaveBeenCalled();
    expect(mocks.notFound).not.toHaveBeenCalled();
  });
});

describe("requireMemberPage", () => {
  it.each(["owner", "admin", "member"])("%s には ActiveMembership を返す", async (userId) => {
    mocks.requireSession.mockResolvedValue(sessionFor(userId, "org-1"));
    expect(await requireMemberPage("/download")).toMatchObject({ role: userId, organizationId: "org-1" });
  });

  it("所属が無ければ null（notFound も redirect も呼ばない）", async () => {
    mocks.requireSession.mockResolvedValue(sessionFor("nobody"));
    expect(await requireMemberPage("/download")).toBeNull();
    expect(mocks.notFound).not.toHaveBeenCalled();
    expect(mocks.redirect).not.toHaveBeenCalled();
  });

  it("未ログインなら /login?next=<pathname> に redirect する", async () => {
    mocks.requireSession.mockRejectedValue(new mocks.AuthorizationError("unauthenticated"));
    await expect(requireMemberPage("/download")).rejects.toThrow("NEXT_REDIRECT");
    expect(mocks.redirect).toHaveBeenCalledWith("/login?next=/download");
  });
});
