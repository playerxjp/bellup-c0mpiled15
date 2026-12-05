import { notFound, redirect } from "next/navigation";
import { resolveActiveOrganizationId } from "@/features/reply-draft/organization";
import { prisma } from "@/server/db";
import { AuthorizationError, type Role, requireSession } from "./guard";

// いまの組織の役割による権限（docs/designdoc/admin-console.md の「権限」）。
// 役割はセッションに持たせず、毎回 member を読む。役割を変えた・外した直後から効く。
// ページと Server Action はどちらも最初にこれを呼ぶ。レイアウトだけでは確かめない（Server Action はレイアウトを通らない）。

/** 管理のページと Server Action を使える役割 */
export const ADMIN_ROLES: readonly Role[] = ["owner", "admin"];

const ROLES: readonly Role[] = ["owner", "admin", "member"];

/** ログインしている人と、いまの組織での役割 */
export type ActiveMembership = {
  userId: string;
  email: string;
  organizationId: string;
  role: Role;
};

function isRole(value: string): value is Role {
  return (ROLES as readonly string[]).includes(value);
}

/** `/login?next=<pathname>`。パスの `/` は読みやすいようにそのまま残す（登録画面の `loginPathFor` と同じ） */
function loginPathFor(pathname: string): string {
  return `/login?next=${encodeURIComponent(pathname).replaceAll("%2F", "/")}`;
}

/**
 * ログインと、いまの組織（`activeOrganizationId` の組織、無ければ最も古い所属）での役割を読む。
 * 所属が無ければ `null`（役割が owner・admin・member のどれでもない所属も、所属が無いものとして扱う）。
 * 未ログインなら `AuthorizationError("unauthenticated")` を投げる。
 */
export async function loadActiveMembership(): Promise<ActiveMembership | null> {
  const session = await requireSession();
  const organizationId = await resolveActiveOrganizationId(prisma, session);
  if (!organizationId) return null;

  const member = await prisma.member.findFirst({
    where: { organizationId, userId: session.user.id },
    select: { role: true },
  });
  if (!member || !isRole(member.role)) return null;

  return { userId: session.user.id, email: session.user.email, organizationId, role: member.role };
}

/**
 * Server Action 用。所属が無い・役割が `allowed` に無ければ `AuthorizationError("forbidden")`、
 * 未ログインなら `AuthorizationError("unauthenticated")` を投げる（どちらも `error.tsx` で扱う）。
 */
export async function requireActiveRole(allowed: readonly Role[]): Promise<ActiveMembership> {
  const membership = await loadActiveMembership();
  if (!membership || !allowed.includes(membership.role)) throw new AuthorizationError("forbidden");
  return membership;
}

/** 未ログインなら `/login?next=<pathname>` に移る。ほかの例外はそのまま投げる */
async function loadForPage(pathname: string): Promise<ActiveMembership | null> {
  try {
    return await loadActiveMembership();
  } catch (error) {
    if (error instanceof AuthorizationError && error.reason === "unauthenticated") redirect(loginPathFor(pathname));
    throw error;
  }
}

/**
 * 管理のページ用。未ログインなら `/login?next=<pathname>` に移る。所属が無い・役割が owner・admin でなければ
 * `notFound()`（管理画面があることも見せない）。`pathname` はそのページのパス（例 `/admin/members`）。
 */
export async function requireAdminPage(pathname: string): Promise<ActiveMembership> {
  const membership = await loadForPage(pathname);
  if (!membership || !ADMIN_ROLES.includes(membership.role)) notFound();
  return membership;
}

/**
 * 所属していれば役割を問わないページ用（ダウンロードなど）。未ログインなら `/login?next=<pathname>` に移る。
 * 所属が無ければ `null`（ページが「組織に所属していません」を出す）。
 */
export async function requireMemberPage(pathname: string): Promise<ActiveMembership | null> {
  return loadForPage(pathname);
}
