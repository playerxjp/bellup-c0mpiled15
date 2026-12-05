import { headers } from "next/headers";
import { prisma } from "@/server/db";
import { auth } from "./index";

export type Role = "owner" | "admin" | "member";

export class AuthorizationError extends Error {
  constructor(readonly reason: "unauthenticated" | "forbidden") {
    super(reason);
  }
}

/** セッションを確かめる。Server Action と Route Handler の最初で呼ぶ（bootstrap 1.6）。 */
export async function requireSession() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) throw new AuthorizationError("unauthenticated");
  return session;
}

/** 対象チームへの所属とロールを確かめる。画面で操作を隠すだけでは権限の代わりにしない。 */
export async function requireMembership(organizationId: string, allowed: Role[]) {
  const session = await requireSession();
  const member = await prisma.member.findFirst({
    where: { organizationId, userId: session.user.id },
  });
  if (!member || !allowed.includes(member.role as Role)) {
    throw new AuthorizationError("forbidden");
  }
  return { session, member };
}
