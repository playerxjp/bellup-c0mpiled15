import { redirect } from "next/navigation";
import { resolveActiveOrganizationId } from "@/features/reply-draft/organization";
import { AuthorizationError, type Role, requireMembership, requireSession } from "@/server/auth/guard";
import { prisma } from "@/server/db";

// 登録画面の認可（docs/designdoc/registration.md の「組織と認可」）。
// ページと Server Action はどちらも最初にこれを呼ぶ。レイアウトだけでは確かめない（Server Action はレイアウトを通らない）。

/** 役割による差はない（#30 の対象外） */
export const REGISTRY_ROLES: Role[] = ["owner", "admin", "member"];

export type RegistryContext = { organizationId: string; userId: string };

/**
 * ログインと、いまの組織への所属を確かめる。所属が 1 つもなければ `null`。
 * 未ログインなら `AuthorizationError("unauthenticated")` を投げる。
 */
export async function requireRegistryContext(): Promise<RegistryContext | null> {
  const session = await requireSession();
  const organizationId = await resolveActiveOrganizationId(prisma, session);
  if (!organizationId) return null;
  await requireMembership(organizationId, REGISTRY_ROLES);
  return { organizationId, userId: session.user.id };
}

/** Server Action 用。所属がなければ `AuthorizationError("forbidden")` を投げる（`error.tsx` で扱う） */
export async function requireRegistryActionContext(): Promise<RegistryContext> {
  const context = await requireRegistryContext();
  if (!context) throw new AuthorizationError("forbidden");
  return context;
}

/** `/login?next=<pathname>`。パスの `/` は読みやすいようにそのまま残す */
export function loginPathFor(pathname: string): string {
  return `/login?next=${encodeURIComponent(pathname).replaceAll("%2F", "/")}`;
}

/**
 * ページ用。未ログインなら `/login?next=<pathname>` に移る。所属がなければ `null`
 * （ページは `NoMembership` を表示する）。`pathname` はそのページのパス（例 `/clients/<id>`）。
 */
export async function requireRegistryPageContext(pathname: string): Promise<RegistryContext | null> {
  try {
    return await requireRegistryContext();
  } catch (error) {
    if (error instanceof AuthorizationError && error.reason === "unauthenticated") redirect(loginPathFor(pathname));
    throw error;
  }
}
