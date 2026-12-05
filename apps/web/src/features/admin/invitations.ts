import type { MemberRole } from "./schema";
import type { AdminFailureReason, Db } from "./types";

// 招待（docs/designdoc/admin-console.md の「招待」「画面」の /admin/invitations と「決めたこと」の 10）。
// メールは送らず、招待のリンク（`<origin>/invite/<id>`）を画面に出して管理者が渡す。

/** 保留中の招待の一覧の 1 行 */
export type PendingInvitation = {
  id: string;
  email: string;
  role: MemberRole;
  /** 有効期限。これ以降は使えない */
  expiresAt: Date;
  /** 招待した人の名前とメールアドレス */
  inviter: { name: string; email: string };
};

const ROLES: readonly MemberRole[] = ["owner", "admin", "member"];

/** DB の役割を 3 つに読む（Better Auth の招待の role は省略できる。未指定は Better Auth の既定の member） */
function toInvitationRole(role: string | null): MemberRole {
  return role !== null && (ROLES as readonly string[]).includes(role) ? (role as MemberRole) : "member";
}

/**
 * いまの組織の保留中の招待。期限切れ（`expiresAt <= now`）は除く（Better Auth も期限ちょうどから使えない扱い）。
 * 期限の近い順、同じなら id の順。
 */
export async function loadPendingInvitations(db: Db, organizationId: string, now: Date): Promise<PendingInvitation[]> {
  const rows = await db.invitation.findMany({
    where: { organizationId, status: "pending", expiresAt: { gt: now } },
    select: {
      id: true,
      email: true,
      role: true,
      expiresAt: true,
      user: { select: { name: true, email: true } },
    },
    orderBy: [{ expiresAt: "asc" }, { id: "asc" }],
  });

  return rows.map((row) => ({
    id: row.id,
    email: row.email,
    role: toInvitationRole(row.role),
    expiresAt: row.expiresAt,
    inviter: { name: row.user.name, email: row.user.email },
  }));
}

/** いまの組織の招待か。他の組織の招待は無いものとして扱う（取り消しの `not_found`） */
export async function isOrganizationInvitation(db: Db, organizationId: string, invitationId: string): Promise<boolean> {
  const invitation = await db.invitation.findFirst({
    where: { id: invitationId, organizationId },
    select: { id: true },
  });
  return invitation !== null;
}

/** 招待を受けるページのパス。画面が `window.location.origin` と組み合わせてリンクにする */
export function invitationPath(id: string): string {
  return `/invite/${encodeURIComponent(id)}`;
}

/** 招待の Server Action が利用者に見せる理由 */
export type InvitationFailureReason = Extract<
  AdminFailureReason,
  "invalid" | "not_found" | "already_member" | "already_invited" | "owner_only"
>;

/** 拒否の理由の文言（設計メモの「画面」の /admin/invitations） */
export const INVITATION_MESSAGES = {
  created: "招待のリンクを作りました。48 時間以内に本人に渡してください",
  reasons: {
    invalid: "入力が正しくありません",
    not_found: "この招待は見つかりません。一覧を読み込み直してください",
    already_member: "すでにメンバーです",
    already_invited: "すでに招待しています",
    owner_only: "owner として招待できるのは owner だけです",
  } satisfies Record<InvitationFailureReason, string>,
} as const;
