import { describe, expect, it } from "vitest";
import {
  ADMIN_MESSAGES,
  acceptInvitationSignUpSchema,
  cancelInvitationSchema,
  changeMemberRoleSchema,
  createInvitationSchema,
  memberRoleSchema,
  removeMemberSchema,
  renameOrganizationSchema,
  usagePeriodSchema,
} from "./schema";

function firstMessage(result: { success: boolean; error?: { issues: { message: string }[] } }) {
  return result.error?.issues[0]?.message;
}

describe("renameOrganizationSchema", () => {
  it("0 文字は拒む", () => {
    const result = renameOrganizationSchema.safeParse({ name: "" });
    expect(result.success).toBe(false);
    expect(firstMessage(result)).toBe(ADMIN_MESSAGES.organizationNameRequired);
  });

  it("空白だけは拒む", () => {
    const result = renameOrganizationSchema.safeParse({ name: " 　\t " });
    expect(result.success).toBe(false);
    expect(firstMessage(result)).toBe(ADMIN_MESSAGES.organizationNameRequired);
  });

  it("100 文字は通す", () => {
    const name = "あ".repeat(100);
    expect(renameOrganizationSchema.parse({ name })).toEqual({ name });
  });

  it("101 文字は拒む", () => {
    const result = renameOrganizationSchema.safeParse({ name: "あ".repeat(101) });
    expect(result.success).toBe(false);
    expect(firstMessage(result)).toBe(ADMIN_MESSAGES.organizationNameTooLong);
  });

  it("前後の空白を除いてから数える", () => {
    expect(renameOrganizationSchema.parse({ name: `  ${"a".repeat(100)}  ` })).toEqual({ name: "a".repeat(100) });
  });
});

describe("usagePeriodSchema", () => {
  it.each([
    ["7", 7],
    ["30", 30],
    ["90", 90],
    [7, 7],
    [["90", "7"], 90],
  ])("%j は %d 日", (days, expected) => {
    expect(usagePeriodSchema.parse({ days })).toEqual({ days: expected });
  });

  it.each([["1"], ["31"], ["365"], ["0"], ["-7"], ["7.0"], [" 7x"], ["abc"], [""], [null], [{}], [true]])(
    "%j は 30 日",
    (days) => {
      expect(usagePeriodSchema.parse({ days })).toEqual({ days: 30 });
    },
  );

  it("未指定は 30 日", () => {
    expect(usagePeriodSchema.parse({})).toEqual({ days: 30 });
  });
});

describe("createInvitationSchema", () => {
  it("メールアドレスの大文字を小文字にし、前後の空白を除く", () => {
    expect(createInvitationSchema.parse({ email: "  New.Member@Example.COM ", role: "member" })).toEqual({
      email: "new.member@example.com",
      role: "member",
    });
  });

  it.each(["admin", "member", "owner"])("役割 %s を受け付ける", (role) => {
    expect(createInvitationSchema.parse({ email: "a@example.com", role }).role).toBe(role);
  });

  it("知らない役割は拒む", () => {
    const result = createInvitationSchema.safeParse({ email: "a@example.com", role: "guest" });
    expect(result.success).toBe(false);
    expect(firstMessage(result)).toBe(ADMIN_MESSAGES.roleRequired);
  });

  it("空・空白だけは拒む", () => {
    expect(firstMessage(createInvitationSchema.safeParse({ email: "  ", role: "member" }))).toBe(
      ADMIN_MESSAGES.emailRequired,
    );
  });

  it("形式が正しくなければ拒む", () => {
    expect(firstMessage(createInvitationSchema.safeParse({ email: "not-an-email", role: "member" }))).toBe(
      ADMIN_MESSAGES.emailInvalid,
    );
  });

  it("254 文字を超えると拒む", () => {
    const email = `${"a".repeat(64)}@${"b".repeat(186)}.com`;
    expect(email.length).toBe(255);
    expect(firstMessage(createInvitationSchema.safeParse({ email, role: "member" }))).toBe(ADMIN_MESSAGES.emailTooLong);
  });
});

describe("memberRoleSchema・changeMemberRoleSchema・removeMemberSchema・cancelInvitationSchema", () => {
  it("役割は owner・admin・member だけ", () => {
    expect(memberRoleSchema.options).toEqual(["owner", "admin", "member"]);
    expect(memberRoleSchema.safeParse("guest").success).toBe(false);
  });

  it("memberId と役割を受け付ける", () => {
    expect(changeMemberRoleSchema.parse({ memberId: " m-1 ", role: "admin" })).toEqual({
      memberId: "m-1",
      role: "admin",
    });
  });

  it("memberId が空なら拒む", () => {
    expect(firstMessage(changeMemberRoleSchema.safeParse({ memberId: " ", role: "admin" }))).toBe(
      ADMIN_MESSAGES.memberRequired,
    );
    expect(firstMessage(removeMemberSchema.safeParse({ memberId: "" }))).toBe(ADMIN_MESSAGES.memberRequired);
    expect(firstMessage(removeMemberSchema.safeParse({}))).toBe(ADMIN_MESSAGES.memberRequired);
  });

  it("invitationId が空なら拒む", () => {
    expect(cancelInvitationSchema.parse({ invitationId: "inv-1" })).toEqual({ invitationId: "inv-1" });
    expect(firstMessage(cancelInvitationSchema.safeParse({ invitationId: "" }))).toBe(
      ADMIN_MESSAGES.invitationRequired,
    );
  });
});

describe("acceptInvitationSignUpSchema", () => {
  const password = "p".repeat(8);

  it("名前は前後の空白を除いて 1〜100 文字", () => {
    expect(acceptInvitationSignUpSchema.parse({ name: "  山田 太郎 ", password })).toEqual({
      name: "山田 太郎",
      password,
    });
    expect(acceptInvitationSignUpSchema.safeParse({ name: "あ".repeat(100), password }).success).toBe(true);
    expect(firstMessage(acceptInvitationSignUpSchema.safeParse({ name: "   ", password }))).toBe(
      ADMIN_MESSAGES.userNameRequired,
    );
    expect(firstMessage(acceptInvitationSignUpSchema.safeParse({ name: "あ".repeat(101), password }))).toBe(
      ADMIN_MESSAGES.userNameTooLong,
    );
  });

  it("パスワードは 8〜128 文字", () => {
    const name = "山田";
    expect(firstMessage(acceptInvitationSignUpSchema.safeParse({ name, password: "p".repeat(7) }))).toBe(
      ADMIN_MESSAGES.passwordTooShort,
    );
    expect(acceptInvitationSignUpSchema.safeParse({ name, password: "p".repeat(8) }).success).toBe(true);
    expect(acceptInvitationSignUpSchema.safeParse({ name, password: "p".repeat(128) }).success).toBe(true);
    expect(firstMessage(acceptInvitationSignUpSchema.safeParse({ name, password: "p".repeat(129) }))).toBe(
      ADMIN_MESSAGES.passwordTooLong,
    );
  });

  it("パスワードの前後の空白は除かない", () => {
    expect(acceptInvitationSignUpSchema.parse({ name: "山田", password: " pass word " }).password).toBe(" pass word ");
  });
});
