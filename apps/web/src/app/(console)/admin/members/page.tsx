import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { allowedRoleOptions, decideRemoval, decideRoleChange, loadMembers } from "@/features/admin/members";
import type { MemberRole } from "@/features/admin/schema";
import { requireAdminPage } from "@/server/auth/context";
import { prisma } from "@/server/db";
import { MemberActions } from "./member-actions";
import { removalMessage, roleChangeMessage } from "./messages";

// メンバーの一覧（docs/designdoc/admin-console.md の「画面」の /admin/members）。owner・admin だけが開ける（member は 404）。
// 操作できない行には操作のボタンを出さず、理由を小さな文で出す。権限は Server Action でも確かめる。

export const metadata = { title: "メンバー | bellup" };

const ROLES: readonly MemberRole[] = ["owner", "admin", "member"];

const dateFormat = new Intl.DateTimeFormat("ja-JP", { dateStyle: "medium", timeZone: "Asia/Tokyo" });

export default async function MembersPage() {
  const membership = await requireAdminPage("/admin/members");
  const { members, ownerCount } = await loadMembers(prisma, membership.organizationId);
  const actorMemberId = members.find((member) => member.userId === membership.userId)?.id ?? "";

  return (
    <main className="mx-auto grid w-full max-w-5xl gap-6 px-4 py-6">
      <h1 className="text-2xl font-semibold tracking-tight">メンバー</h1>
      <Card className="py-0">
        <CardContent className="px-0">
          <ul aria-label="メンバーの一覧" className="divide-y">
            {members.map((member) => {
              const isSelf = member.id === actorMemberId;
              const rule = { actorRole: membership.role, actorMemberId, target: member, ownerCount };
              const roleOptions = allowedRoleOptions(rule);
              // 変えられる役割がいまの役割だけなら、ほかの役割にしたときの理由を出す
              const roleDenied = ROLES.filter((role) => role !== member.role)
                .map((newRole) => decideRoleChange({ ...rule, newRole }))
                .find((decision) => !decision.ok);
              const removal = decideRemoval(rule);

              return (
                <li
                  key={member.id}
                  aria-label={member.name}
                  className="flex flex-col gap-3 px-6 py-4 sm:flex-row sm:items-start sm:justify-between"
                >
                  <div className="grid gap-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">{member.name}</span>
                      {isSelf && <Badge variant="secondary">あなた</Badge>}
                    </div>
                    <span className="text-sm break-all text-muted-foreground">{member.email}</span>
                    <span className="text-sm text-muted-foreground">
                      役割 <span className="font-medium text-foreground">{member.role}</span>・参加日{" "}
                      <time dateTime={member.joinedAt.toISOString()}>{dateFormat.format(member.joinedAt)}</time>
                    </span>
                  </div>
                  <MemberActions
                    member={{ id: member.id, name: member.name, role: member.role }}
                    isSelf={isSelf}
                    roleOptions={roleOptions.length > 1 ? roleOptions : []}
                    roleLockedMessage={
                      roleOptions.length > 1 || !roleDenied || roleDenied.ok
                        ? null
                        : roleChangeMessage(roleDenied.reason)
                    }
                    canRemove={removal.ok}
                    removalLockedMessage={removal.ok ? null : removalMessage(removal.reason)}
                  />
                </li>
              );
            })}
          </ul>
        </CardContent>
      </Card>
    </main>
  );
}
