import { APIError } from "better-auth/api";
import type { MemberRole } from "./schema";
import type { AdminDecision, AdminFailureReason, Db } from "./types";

// メンバーの規則（docs/designdoc/admin-console.md の「権限」「API」と「決めたこと」の 8・9）。
// 画面のボタンの出し分けと Server Action の両方で使う。Better Auth 1.7.29 の organization の API
// （routes/crud-members.mjs・crud-invites.mjs）も同じ規則で拒むので、ここは利用者に見せる理由を先に返すためのもの。
//
// member は管理の操作をできない。Server Action は `requireActiveRole(["owner", "admin"])` で先に拒むが、
// ここでも member の操作は `owner_only` で拒む（ok を返さない）。

const ROLE_ORDER: readonly MemberRole[] = ["owner", "admin", "member"];

const OK: AdminDecision = { ok: true };

function deny(reason: AdminFailureReason): AdminDecision {
  return { ok: false, reason };
}

export type MemberTarget = { id: string; role: MemberRole };

export type RoleChangeInput = {
  /** 操作する人のいまの組織での役割 */
  actorRole: MemberRole;
  /** 操作する人の member の id */
  actorMemberId: string;
  /** 役割を変える相手 */
  target: MemberTarget;
  newRole: MemberRole;
  /** いまの組織の owner の人数 */
  ownerCount: number;
};

/**
 * 役割を変えられるか。
 * - 同じ役割への変更は `ok`（何も変わらない）
 * - owner 以外が owner の役割を変える・owner にする → `owner_only`
 * - 最後の owner を owner 以外にする → `last_owner`（自分でも同じ。最後の owner でなければ自分を下げられる）
 */
export function decideRoleChange({ actorRole, target, newRole, ownerCount }: RoleChangeInput): AdminDecision {
  if (target.role === newRole) return OK;
  if (actorRole !== "owner") {
    if (actorRole === "member") return deny("owner_only");
    if (target.role === "owner" || newRole === "owner") return deny("owner_only");
  }
  if (target.role === "owner" && ownerCount <= 1) return deny("last_owner");
  return OK;
}

export type RemovalInput = Omit<RoleChangeInput, "newRole">;

/**
 * チームから外せるか。
 * - 自分 → `self`（退会は対象外）
 * - owner 以外が owner を外す → `owner_only`
 * - 最後の owner を外す → `last_owner`
 */
export function decideRemoval({ actorRole, actorMemberId, target, ownerCount }: RemovalInput): AdminDecision {
  if (target.id === actorMemberId) return deny("self");
  if (actorRole === "member") return deny("owner_only");
  if (target.role === "owner" && actorRole !== "owner") return deny("owner_only");
  if (target.role === "owner" && ownerCount <= 1) return deny("last_owner");
  return OK;
}

/** 招待できる役割。owner は owner・admin・member、admin は admin・member、member は空 */
export function allowedInviteRoles(actorRole: MemberRole): MemberRole[] {
  switch (actorRole) {
    case "owner":
      return ["owner", "admin", "member"];
    case "admin":
      return ["admin", "member"];
    case "member":
      return [];
  }
}

/**
 * 行ごとに選べる役割（画面の選択肢）。いまの役割を含め、`decideRoleChange` が `ok` になる役割を owner → admin → member の順に返す。
 * いまの役割だけなら、その行の役割は変えられない
 */
export function allowedRoleOptions(input: Omit<RoleChangeInput, "newRole">): MemberRole[] {
  return ROLE_ORDER.filter((newRole) => decideRoleChange({ ...input, newRole }).ok);
}

// --- 一覧 ---

export type MemberListItem = {
  /** member の id */
  id: string;
  userId: string;
  name: string;
  email: string;
  role: MemberRole;
  /** 参加日（member の作成日時） */
  joinedAt: Date;
};

export type MemberList = {
  /** 役割（owner → admin → member）、次に参加日の順 */
  members: MemberListItem[];
  ownerCount: number;
};

/** DB の役割を 3 つに読む。Better Auth はこの 3 つしか作らないが、知らない値は権限の最も弱い member として扱う */
function toMemberRole(role: string): MemberRole {
  return (ROLE_ORDER as readonly string[]).includes(role) ? (role as MemberRole) : "member";
}

/** いまの組織のメンバーの一覧と owner の人数 */
export async function loadMembers(db: Db, organizationId: string): Promise<MemberList> {
  const rows = await db.member.findMany({
    where: { organizationId },
    select: { id: true, userId: true, role: true, createdAt: true, user: { select: { name: true, email: true } } },
  });

  const members = rows
    .map(
      (row): MemberListItem => ({
        id: row.id,
        userId: row.userId,
        name: row.user.name,
        email: row.user.email,
        role: toMemberRole(row.role),
        joinedAt: row.createdAt,
      }),
    )
    .sort(
      (a, b) =>
        ROLE_ORDER.indexOf(a.role) - ROLE_ORDER.indexOf(b.role) ||
        a.joinedAt.getTime() - b.joinedAt.getTime() ||
        (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
    );

  return { members, ownerCount: members.filter((member) => member.role === "owner").length };
}

// --- Better Auth の拒否の読み替え ---

const BETTER_AUTH_REASONS: Readonly<Record<string, AdminFailureReason>> = {
  YOU_CANNOT_LEAVE_THE_ORGANIZATION_AS_THE_ONLY_OWNER: "last_owner",
  YOU_CANNOT_LEAVE_THE_ORGANIZATION_WITHOUT_AN_OWNER: "last_owner",
  YOU_ARE_NOT_ALLOWED_TO_UPDATE_THIS_MEMBER: "owner_only",
  YOU_ARE_NOT_ALLOWED_TO_DELETE_THIS_MEMBER: "owner_only",
  YOU_ARE_NOT_ALLOWED_TO_INVITE_USER_WITH_THIS_ROLE: "owner_only",
  MEMBER_NOT_FOUND: "not_found",
  USER_IS_ALREADY_A_MEMBER_OF_THIS_ORGANIZATION: "already_member",
  USER_IS_ALREADY_INVITED_TO_THIS_ORGANIZATION: "already_invited",
};

/**
 * Better Auth の organization の API が投げた `APIError` の `code` を、利用者に見せる理由に読み替える。
 * `APIError` でない・知らないコードは `null`（呼び出し側がそのまま投げる）
 */
export function toMemberActionReason(error: unknown): AdminFailureReason | null {
  if (!(error instanceof APIError)) return null;
  const code = error.body?.code;
  if (typeof code !== "string") return null;
  return Object.hasOwn(BETTER_AUTH_REASONS, code) ? (BETTER_AUTH_REASONS[code] ?? null) : null;
}
