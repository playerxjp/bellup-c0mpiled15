import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { loadPendingInvitations } from "@/features/admin/invitations";
import { allowedInviteRoles } from "@/features/admin/members";
import { requireAdminPage } from "@/server/auth/context";
import { prisma } from "@/server/db";
import { InvitationForm } from "./invitation-form";
import { PendingInvitationList } from "./pending-invitation-list";

// 招待の画面（docs/designdoc/admin-console.md の「画面」の /admin/invitations）。owner・admin だけ。ほかは 404。

export const dynamic = "force-dynamic";

export const metadata = { title: "招待 | bellup" };

const dateTimeFormat = new Intl.DateTimeFormat("ja-JP", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Tokyo",
});

export default async function AdminInvitationsPage() {
  const membership = await requireAdminPage("/admin/invitations");
  const invitations = await loadPendingInvitations(prisma, membership.organizationId, new Date());

  return (
    <main className="mx-auto grid w-full max-w-5xl gap-6 px-4 py-6">
      <h1 className="text-2xl font-semibold tracking-tight">招待</h1>
      <Card>
        <CardHeader>
          <CardTitle>
            <h2>メンバーを招待する</h2>
          </CardTitle>
        </CardHeader>
        <CardContent>
          <InvitationForm roles={allowedInviteRoles(membership.role)} />
        </CardContent>
      </Card>
      <section aria-labelledby="pending-invitations-heading" className="grid gap-3">
        <h2 id="pending-invitations-heading" className="text-lg font-semibold">
          保留中の招待
        </h2>
        <PendingInvitationList
          invitations={invitations.map((invitation) => ({
            id: invitation.id,
            email: invitation.email,
            role: invitation.role,
            expiresAt: invitation.expiresAt.toISOString(),
            expiresAtLabel: dateTimeFormat.format(invitation.expiresAt),
            inviterName: invitation.inviter.name,
          }))}
        />
      </section>
    </main>
  );
}
