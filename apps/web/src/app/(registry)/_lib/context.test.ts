import { beforeEach, describe, expect, it, vi } from "vitest";

// 認可の関数・いまの組織・DB・redirect は差し替える（#47 の受け入れ条件）
const mocks = vi.hoisted(() => {
  class AuthorizationError extends Error {
    constructor(readonly reason: "unauthenticated" | "forbidden") {
      super(reason);
    }
  }
  return {
    AuthorizationError,
    requireSession: vi.fn(),
    requireMembership: vi.fn(),
    resolveActiveOrganizationId: vi.fn(),
    redirect: vi.fn((url: string) => {
      throw new Error(`NEXT_REDIRECT ${url}`);
    }),
    prisma: { fake: "prisma" },
  };
});

vi.mock("@/server/auth/guard", () => ({
  AuthorizationError: mocks.AuthorizationError,
  requireSession: mocks.requireSession,
  requireMembership: mocks.requireMembership,
}));
vi.mock("@/features/reply-draft/organization", () => ({
  resolveActiveOrganizationId: mocks.resolveActiveOrganizationId,
}));
vi.mock("@/server/db", () => ({ prisma: mocks.prisma }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));

const { loginPathFor, requireRegistryActionContext, requireRegistryContext, requireRegistryPageContext } = await import(
  "./context"
);

const session = { user: { id: "user-1", email: "owner@example.com" }, session: { activeOrganizationId: "org-1" } };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireSession.mockResolvedValue(session);
  mocks.resolveActiveOrganizationId.mockResolvedValue("org-1");
  mocks.requireMembership.mockResolvedValue({ session, member: { role: "member" } });
});

describe("requireRegistryContext", () => {
  it("requireSession → いまの組織 → requireMembership の順に呼び、組織とユーザーを返す", async () => {
    expect(await requireRegistryContext()).toEqual({ organizationId: "org-1", userId: "user-1" });

    expect(mocks.resolveActiveOrganizationId).toHaveBeenCalledWith(mocks.prisma, session);
    const [sessionOrder] = mocks.requireSession.mock.invocationCallOrder;
    const [organizationOrder] = mocks.resolveActiveOrganizationId.mock.invocationCallOrder;
    const [membershipOrder] = mocks.requireMembership.mock.invocationCallOrder;
    expect(sessionOrder).toBeLessThan(organizationOrder);
    expect(organizationOrder).toBeLessThan(membershipOrder);
  });

  it("owner・admin・member の 3 つの役割を渡す", async () => {
    await requireRegistryContext();
    expect(mocks.requireMembership).toHaveBeenCalledWith("org-1", ["owner", "admin", "member"]);
  });

  it("未ログインなら投げ、組織を調べない", async () => {
    mocks.requireSession.mockRejectedValue(new mocks.AuthorizationError("unauthenticated"));
    await expect(requireRegistryContext()).rejects.toMatchObject({ reason: "unauthenticated" });
    expect(mocks.resolveActiveOrganizationId).not.toHaveBeenCalled();
    expect(mocks.requireMembership).not.toHaveBeenCalled();
  });

  it("所属がなければ null", async () => {
    mocks.resolveActiveOrganizationId.mockResolvedValue(null);
    expect(await requireRegistryContext()).toBeNull();
    expect(mocks.requireMembership).not.toHaveBeenCalled();
  });

  it("requireMembership が投げたらそのまま投げる", async () => {
    mocks.requireMembership.mockRejectedValue(new mocks.AuthorizationError("forbidden"));
    await expect(requireRegistryContext()).rejects.toMatchObject({ reason: "forbidden" });
  });
});

describe("requireRegistryActionContext", () => {
  it("所属があれば組織とユーザーを返す", async () => {
    expect(await requireRegistryActionContext()).toEqual({ organizationId: "org-1", userId: "user-1" });
  });

  it("所属がなければ forbidden を投げる", async () => {
    mocks.resolveActiveOrganizationId.mockResolvedValue(null);
    await expect(requireRegistryActionContext()).rejects.toMatchObject({ reason: "forbidden" });
  });

  it("未ログインなら unauthenticated を投げる（redirect しない）", async () => {
    mocks.requireSession.mockRejectedValue(new mocks.AuthorizationError("unauthenticated"));
    await expect(requireRegistryActionContext()).rejects.toMatchObject({ reason: "unauthenticated" });
    expect(mocks.redirect).not.toHaveBeenCalled();
  });
});

describe("requireRegistryPageContext", () => {
  it("未ログインなら /login?next=<pathname> に redirect する", async () => {
    mocks.requireSession.mockRejectedValue(new mocks.AuthorizationError("unauthenticated"));
    await expect(requireRegistryPageContext("/clients")).rejects.toThrow("NEXT_REDIRECT");
    expect(mocks.redirect).toHaveBeenCalledWith("/login?next=/clients");
  });

  it("所属がなければ null（redirect しない）", async () => {
    mocks.resolveActiveOrganizationId.mockResolvedValue(null);
    expect(await requireRegistryPageContext("/clients")).toBeNull();
    expect(mocks.redirect).not.toHaveBeenCalled();
  });

  it("forbidden は redirect せずに投げる", async () => {
    mocks.requireMembership.mockRejectedValue(new mocks.AuthorizationError("forbidden"));
    await expect(requireRegistryPageContext("/clients")).rejects.toMatchObject({ reason: "forbidden" });
    expect(mocks.redirect).not.toHaveBeenCalled();
  });

  it("ログインしていて所属があれば組織とユーザーを返す", async () => {
    expect(await requireRegistryPageContext("/clients/abc")).toEqual({ organizationId: "org-1", userId: "user-1" });
  });
});

describe("loginPathFor", () => {
  it("パスの / は残し、ほかの記号は符号化する", () => {
    expect(loginPathFor("/clients/abc/edit")).toBe("/login?next=/clients/abc/edit");
    expect(loginPathFor("/contacts/new?clientId=a&x=1")).toBe("/login?next=/contacts/new%3FclientId%3Da%26x%3D1");
  });
});
