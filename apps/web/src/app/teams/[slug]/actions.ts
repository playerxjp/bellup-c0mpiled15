"use server";

import { revalidatePath } from "next/cache";
import { ANNOUNCEMENT_POSTER_ROLES } from "@/features/announcement/permissions";
import type { AnnouncementInvalidReason } from "@/features/announcement/schema";
import { parseAnnouncementBody } from "@/features/announcement/schema";
import { requireMembership } from "@/server/auth/guard";
import { prisma } from "@/server/db";

export type PostAnnouncementState =
  | { status: "idle" }
  | { status: "posted" }
  | { status: "invalid"; reason: AnnouncementInvalidReason; body: string };

/** お知らせを投稿する（docs/designdoc/team-announcements.md）。オーナー以外は例外で拒否する */
export async function postAnnouncement(
  _prevState: PostAnnouncementState,
  formData: FormData,
): Promise<PostAnnouncementState> {
  const organizationId = formData.get("organizationId");
  const { session, member } = await requireMembership(
    typeof organizationId === "string" ? organizationId : "",
    ANNOUNCEMENT_POSTER_ROLES,
  );

  const rawBody = formData.get("body");
  const parsed = parseAnnouncementBody(rawBody);
  if (!parsed.ok) {
    return { status: "invalid", reason: parsed.reason, body: typeof rawBody === "string" ? rawBody : "" };
  }

  const announcement = await prisma.announcement.create({
    data: { organizationId: member.organizationId, authorId: session.user.id, body: parsed.body },
    select: { organization: { select: { slug: true } } },
  });
  revalidatePath(`/teams/${announcement.organization.slug}`);
  return { status: "posted" };
}
