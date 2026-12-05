import type { prisma } from "@/server/db";

// 招待を受けるページ /invite/<id>（docs/designdoc/admin-console.md の「招待」「API」）。
// ログイン前にも開くので、見せるのはチーム名と招待されたメールアドレスだけにする（招待した人・役割は返さない）。

/** 招待を読む DB。Vitest では偽の DB を渡す */
export type InvitationAcceptanceDb = Pick<typeof prisma, "invitation">;

/** 招待を受けるページに出すもの */
export type InvitationForAcceptance =
  | { status: "valid"; organizationName: string; email: string }
  | { status: "unusable" };

/**
 * 招待を受けられるか読む。招待が無い・期限切れ（`expiresAt <= now`）・`pending` 以外（取り消し・使用済み・辞退）は
 * `unusable`。期限の判定はアカウント作成のフック（`src/server/auth/sign-up-guard.ts` の `canSignUp`）と同じ。
 */
export async function loadInvitationForAcceptance(
  db: InvitationAcceptanceDb,
  id: string,
  now: Date,
): Promise<InvitationForAcceptance> {
  if (id.trim() === "") return { status: "unusable" };
  const invitation = await db.invitation.findUnique({
    where: { id },
    select: { email: true, status: true, expiresAt: true, organization: { select: { name: true } } },
  });
  if (!invitation) return { status: "unusable" };
  if (invitation.status !== "pending") return { status: "unusable" };
  if (invitation.expiresAt.getTime() <= now.getTime()) return { status: "unusable" };
  return { status: "valid", organizationName: invitation.organization.name, email: invitation.email };
}

/** 招待のメールアドレスとログイン中のメールアドレスが同じか（大文字・小文字と前後の空白を区別しない） */
export function isSameEmail(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}
