import { notFound } from "next/navigation";
import { ANNOUNCEMENT_LIST_LIMIT, formatAnnouncementDate } from "@/features/announcement/list";
import { canPostAnnouncement } from "@/features/announcement/permissions";
import { AuthorizationError, requireMembership } from "@/server/auth/guard";
import { prisma } from "@/server/db";
import { AnnouncementForm } from "./announcement-form";

export default async function TeamPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const organization = await prisma.organization.findUnique({ where: { slug } });
  if (!organization) notFound();

  // 未ログイン・所属していない場合は、チームの有無を明かさないよう存在しないチームと同じ 404 にする
  let role: string;
  try {
    const { member } = await requireMembership(organization.id, ["owner", "admin", "member"]);
    role = member.role;
  } catch (error) {
    if (error instanceof AuthorizationError) notFound();
    throw error;
  }

  const announcements = await prisma.announcement.findMany({
    where: { organizationId: organization.id },
    // 同じ時刻のときは UUID v7（時刻順）で並べる
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: ANNOUNCEMENT_LIST_LIMIT,
    include: { author: { select: { name: true } } },
  });

  return (
    <main>
      <h1>{organization.name}</h1>
      <section aria-labelledby="announcements-heading">
        <h2 id="announcements-heading">お知らせ</h2>
        {canPostAnnouncement(role) && <AnnouncementForm organizationId={organization.id} />}
        {announcements.length === 0 ? (
          <p>お知らせはまだありません。</p>
        ) : (
          <ul aria-label="お知らせ一覧" style={{ paddingLeft: 0, listStyle: "none" }}>
            {announcements.map((announcement) => (
              <li key={announcement.id} style={{ borderTop: "1px solid #ddd", padding: "0.5rem 0" }}>
                <p style={{ margin: 0, whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{announcement.body}</p>
                <small>
                  {announcement.author.name}・
                  <time dateTime={announcement.createdAt.toISOString()}>
                    {formatAnnouncementDate(announcement.createdAt)}
                  </time>
                </small>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
