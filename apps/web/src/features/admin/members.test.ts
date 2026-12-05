import { APIError } from "better-auth/api";
import { describe, expect, it, vi } from "vitest";
import {
  allowedInviteRoles,
  allowedRoleOptions,
  decideRemoval,
  decideRoleChange,
  loadMembers,
  toMemberActionReason,
} from "./members";
import type { MemberRole } from "./schema";
import type { Db } from "./types";

const ACTOR = "m-actor";

function target(role: MemberRole, id = "m-target") {
  return { id, role };
}

describe("decideRoleChange", () => {
  it("owner が 1 人のとき、その owner を admin・member にすると last_owner", () => {
    for (const newRole of ["admin", "member"] as const) {
      expect(
        decideRoleChange({ actorRole: "owner", actorMemberId: ACTOR, target: target("owner"), newRole, ownerCount: 1 }),
      ).toEqual({ ok: false, reason: "last_owner" });
    }
  });

  it("owner が 2 人なら、もう 1 人の owner を admin にできる", () => {
    expect(
      decideRoleChange({
        actorRole: "owner",
        actorMemberId: ACTOR,
        target: target("owner"),
        newRole: "admin",
        ownerCount: 2,
      }),
    ).toEqual({ ok: true });
  });

  it("owner は member・admin を owner にできる", () => {
    for (const role of ["admin", "member"] as const) {
      expect(
        decideRoleChange({
          actorRole: "owner",
          actorMemberId: ACTOR,
          target: target(role),
          newRole: "owner",
          ownerCount: 1,
        }),
      ).toEqual({ ok: true });
    }
  });

  it("admin が owner の役割を変える・owner にすると owner_only", () => {
    expect(
      decideRoleChange({
        actorRole: "admin",
        actorMemberId: ACTOR,
        target: target("owner"),
        newRole: "admin",
        ownerCount: 2,
      }),
    ).toEqual({ ok: false, reason: "owner_only" });
    expect(
      decideRoleChange({
        actorRole: "admin",
        actorMemberId: ACTOR,
        target: target("member"),
        newRole: "owner",
        ownerCount: 1,
      }),
    ).toEqual({ ok: false, reason: "owner_only" });
    // 自分を owner にするのも同じ
    expect(
      decideRoleChange({
        actorRole: "admin",
        actorMemberId: ACTOR,
        target: target("admin", ACTOR),
        newRole: "owner",
        ownerCount: 1,
      }),
    ).toEqual({ ok: false, reason: "owner_only" });
  });

  it("admin は member↔admin を変えられる", () => {
    expect(
      decideRoleChange({
        actorRole: "admin",
        actorMemberId: ACTOR,
        target: target("member"),
        newRole: "admin",
        ownerCount: 1,
      }),
    ).toEqual({ ok: true });
    expect(
      decideRoleChange({
        actorRole: "admin",
        actorMemberId: ACTOR,
        target: target("admin"),
        newRole: "member",
        ownerCount: 1,
      }),
    ).toEqual({ ok: true });
  });

  it("自分の役割を下げられる（最後の owner でなければ）", () => {
    expect(
      decideRoleChange({
        actorRole: "admin",
        actorMemberId: ACTOR,
        target: target("admin", ACTOR),
        newRole: "member",
        ownerCount: 1,
      }),
    ).toEqual({ ok: true });
    expect(
      decideRoleChange({
        actorRole: "owner",
        actorMemberId: ACTOR,
        target: target("owner", ACTOR),
        newRole: "admin",
        ownerCount: 2,
      }),
    ).toEqual({ ok: true });
    expect(
      decideRoleChange({
        actorRole: "owner",
        actorMemberId: ACTOR,
        target: target("owner", ACTOR),
        newRole: "member",
        ownerCount: 1,
      }),
    ).toEqual({ ok: false, reason: "last_owner" });
  });

  it("同じ役割への変更は ok（最後の owner でも）", () => {
    expect(
      decideRoleChange({
        actorRole: "owner",
        actorMemberId: ACTOR,
        target: target("owner", ACTOR),
        newRole: "owner",
        ownerCount: 1,
      }),
    ).toEqual({ ok: true });
  });

  it("member は役割を変えられない", () => {
    expect(
      decideRoleChange({
        actorRole: "member",
        actorMemberId: ACTOR,
        target: target("member"),
        newRole: "admin",
        ownerCount: 1,
      }),
    ).toEqual({ ok: false, reason: "owner_only" });
  });
});

describe("decideRemoval", () => {
  it("owner が 1 人のとき、その owner を外すと last_owner、2 人なら ok", () => {
    expect(decideRemoval({ actorRole: "owner", actorMemberId: ACTOR, target: target("owner"), ownerCount: 1 })).toEqual(
      {
        ok: false,
        reason: "last_owner",
      },
    );
    expect(decideRemoval({ actorRole: "owner", actorMemberId: ACTOR, target: target("owner"), ownerCount: 2 })).toEqual(
      {
        ok: true,
      },
    );
  });

  it("admin が owner を外すと owner_only（owner が 2 人でも）", () => {
    expect(decideRemoval({ actorRole: "admin", actorMemberId: ACTOR, target: target("owner"), ownerCount: 2 })).toEqual(
      {
        ok: false,
        reason: "owner_only",
      },
    );
  });

  it("admin・owner は member・admin を外せる", () => {
    for (const actorRole of ["owner", "admin"] as const) {
      for (const role of ["member", "admin"] as const) {
        expect(decideRemoval({ actorRole, actorMemberId: ACTOR, target: target(role), ownerCount: 1 })).toEqual({
          ok: true,
        });
      }
    }
  });

  it("自分を外すと self", () => {
    for (const actorRole of ["owner", "admin"] as const) {
      expect(
        decideRemoval({ actorRole, actorMemberId: ACTOR, target: target(actorRole, ACTOR), ownerCount: 2 }),
      ).toEqual({ ok: false, reason: "self" });
    }
  });

  it("member は外せない", () => {
    expect(
      decideRemoval({ actorRole: "member", actorMemberId: ACTOR, target: target("member"), ownerCount: 1 }),
    ).toEqual({ ok: false, reason: "owner_only" });
  });
});

describe("allowedInviteRoles", () => {
  it.each([
    ["owner", ["owner", "admin", "member"]],
    ["admin", ["admin", "member"]],
    ["member", []],
  ] as const)("%s は %j を招待できる", (actorRole, roles) => {
    expect(allowedInviteRoles(actorRole)).toEqual(roles);
  });
});

describe("allowedRoleOptions", () => {
  it("owner は owner が 2 人なら別の owner をどの役割にもできる", () => {
    expect(
      allowedRoleOptions({ actorRole: "owner", actorMemberId: ACTOR, target: target("owner"), ownerCount: 2 }),
    ).toEqual(["owner", "admin", "member"]);
  });

  it("最後の owner の行はいまの役割だけ", () => {
    expect(
      allowedRoleOptions({ actorRole: "owner", actorMemberId: ACTOR, target: target("owner", ACTOR), ownerCount: 1 }),
    ).toEqual(["owner"]);
  });

  it("admin は owner の行を変えられず、member の行は admin・member", () => {
    expect(
      allowedRoleOptions({ actorRole: "admin", actorMemberId: ACTOR, target: target("owner"), ownerCount: 2 }),
    ).toEqual(["owner"]);
    expect(
      allowedRoleOptions({ actorRole: "admin", actorMemberId: ACTOR, target: target("member"), ownerCount: 1 }),
    ).toEqual(["admin", "member"]);
  });
});

describe("loadMembers", () => {
  type Row = {
    id: string;
    userId: string;
    organizationId: string;
    role: string;
    createdAt: Date;
    user: { name: string; email: string };
  };

  const rows: Row[] = [
    row("m-1", "member", "2026-01-01"),
    row("m-2", "owner", "2026-03-01"),
    row("m-3", "admin", "2026-02-01"),
    row("m-4", "owner", "2026-01-15"),
    row("m-5", "member", "2025-12-01"),
    { ...row("m-6", "owner", "2025-01-01"), organizationId: "org-other" },
  ];

  function row(id: string, role: string, joined: string): Row {
    return {
      id,
      userId: `user-${id}`,
      organizationId: "org-1",
      role,
      createdAt: new Date(joined),
      user: { name: `名前 ${id}`, email: `${id}@example.com` },
    };
  }

  function createFakeDb() {
    const findMany = vi.fn(async (args: { where: { organizationId: string } }) =>
      rows.filter((r) => r.organizationId === args.where.organizationId),
    );
    return { db: { member: { findMany } } as unknown as Db, findMany };
  }

  it("いまの組織のメンバーを役割（owner → admin → member）、次に参加日の順に返し、owner の人数を数える", async () => {
    const { db, findMany } = createFakeDb();
    const result = await loadMembers(db, "org-1");

    expect(findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { organizationId: "org-1" } }));
    expect(result.members.map((m) => m.id)).toEqual(["m-4", "m-2", "m-3", "m-5", "m-1"]);
    expect(result.ownerCount).toBe(2);
    expect(result.members[0]).toEqual({
      id: "m-4",
      userId: "user-m-4",
      name: "名前 m-4",
      email: "m-4@example.com",
      role: "owner",
      joinedAt: new Date("2026-01-15"),
    });
  });

  it("メンバーがいなければ空で owner は 0 人", async () => {
    const { db } = createFakeDb();
    expect(await loadMembers(db, "org-empty")).toEqual({ members: [], ownerCount: 0 });
  });
});

describe("toMemberActionReason", () => {
  function apiError(code: string) {
    return APIError.from("BAD_REQUEST", { code, message: code });
  }

  it.each([
    ["YOU_CANNOT_LEAVE_THE_ORGANIZATION_AS_THE_ONLY_OWNER", "last_owner"],
    ["YOU_CANNOT_LEAVE_THE_ORGANIZATION_WITHOUT_AN_OWNER", "last_owner"],
    ["YOU_ARE_NOT_ALLOWED_TO_UPDATE_THIS_MEMBER", "owner_only"],
    ["YOU_ARE_NOT_ALLOWED_TO_DELETE_THIS_MEMBER", "owner_only"],
    ["YOU_ARE_NOT_ALLOWED_TO_INVITE_USER_WITH_THIS_ROLE", "owner_only"],
    ["MEMBER_NOT_FOUND", "not_found"],
    ["USER_IS_ALREADY_A_MEMBER_OF_THIS_ORGANIZATION", "already_member"],
    ["USER_IS_ALREADY_INVITED_TO_THIS_ORGANIZATION", "already_invited"],
  ])("%s は %s", (code, reason) => {
    expect(toMemberActionReason(apiError(code))).toBe(reason);
  });

  it("知らないコード・APIError でないものは null", () => {
    expect(toMemberActionReason(apiError("ORGANIZATION_NOT_FOUND"))).toBeNull();
    expect(toMemberActionReason(apiError("toString"))).toBeNull();
    expect(toMemberActionReason(new APIError("INTERNAL_SERVER_ERROR"))).toBeNull();
    expect(toMemberActionReason(new Error("MEMBER_NOT_FOUND"))).toBeNull();
    expect(toMemberActionReason({ body: { code: "MEMBER_NOT_FOUND" } })).toBeNull();
    expect(toMemberActionReason(null)).toBeNull();
  });
});
