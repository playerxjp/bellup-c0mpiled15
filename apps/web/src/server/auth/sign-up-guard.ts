import type { prisma } from "@/server/db";

// 招待のないアカウント作成を止める（docs/designdoc/admin-console.md の「招待のないアカウント作成を止める」）。
// index.ts の hooks.before が /sign-up/email のときに呼ぶ。

/** 招待を探す DB。Vitest では偽の DB を渡す */
export type SignUpGuardDb = Pick<typeof prisma, "invitation">;

/** 前後の空白を除いて小文字にそろえる。招待の email は Better Auth の createInvitation が小文字で保存する */
export function normalizeSignUpEmail(email: string): string {
  return email.trim().toLowerCase();
}

/**
 * このメールアドレスでアカウントを作れるか。保留中（`status = 'pending'`）で期限内（`expiresAt > now`）の招待が
 * 1 件以上あれば `true`。どの組織の招待でもよい（参加する組織は `/invite/<id>` の受け入れで決まる）。
 */
export async function canSignUp(db: SignUpGuardDb, email: string, now: Date): Promise<boolean> {
  const normalized = normalizeSignUpEmail(email);
  if (normalized === "") return false;
  const invitation = await db.invitation.findFirst({
    // 小文字で保存されていない行（API を通さずに作ったものなど）にも合うよう、大文字・小文字を区別しない
    where: { email: { equals: normalized, mode: "insensitive" }, status: "pending", expiresAt: { gt: now } },
    select: { id: true },
  });
  return invitation !== null;
}
