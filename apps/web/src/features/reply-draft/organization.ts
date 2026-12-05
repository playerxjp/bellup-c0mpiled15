import type { Db } from "./types";

export type SessionForOrganization = {
  user: { id: string };
  session: { activeOrganizationId?: string | null };
};

/**
 * いまの組織を決める。セッションの `activeOrganizationId`（所属していれば）か、なければ最も古い所属。
 * 所属が 1 つもなければ null。
 */
export async function resolveActiveOrganizationId(db: Db, session: SessionForOrganization): Promise<string | null> {
  const userId = session.user.id;
  const activeOrganizationId = session.session.activeOrganizationId;

  if (activeOrganizationId) {
    const active = await db.member.findFirst({
      where: { userId, organizationId: activeOrganizationId },
      select: { organizationId: true },
    });
    if (active) return active.organizationId;
  }

  const oldest = await db.member.findFirst({
    where: { userId },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: { organizationId: true },
  });
  return oldest?.organizationId ?? null;
}
