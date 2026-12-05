"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { INVITATION_MESSAGES } from "@/features/admin/invitations";
import type { MemberRole } from "@/features/admin/schema";
import { cancelInvitation } from "./actions";
import { CopyButton } from "./copy-button";
import { invitationUrl } from "./invitation-link";

export type PendingInvitationRow = {
  id: string;
  email: string;
  role: MemberRole;
  /** ISO 8601 */
  expiresAt: string;
  /** 表示用の期限（サーバーで Asia/Tokyo で整形した値） */
  expiresAtLabel: string;
  inviterName: string;
};

/** 保留中の招待の一覧（メールアドレス・役割・期限・招待した人）。行ごとに「リンクをコピー」「取り消す」 */
export function PendingInvitationList({ invitations }: { invitations: PendingInvitationRow[] }) {
  const router = useRouter();
  const [message, setMessage] = useState<string | null>(null);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  function cancel(id: string) {
    setMessage(null);
    setPendingId(id);
    startTransition(async () => {
      const result = await cancelInvitation({ invitationId: id });
      setPendingId(null);
      if (!result.ok) setMessage(INVITATION_MESSAGES.reasons[result.reason]);
      router.refresh();
    });
  }

  return (
    <div className="grid gap-3">
      {message && (
        <p role="alert" className="text-sm text-destructive">
          {message}
        </p>
      )}
      <Card className="py-0">
        <CardContent className="px-0">
          {invitations.length === 0 ? (
            <p className="px-6 py-6 text-sm text-muted-foreground">保留中の招待はありません</p>
          ) : (
            <ul aria-label="保留中の招待の一覧" className="divide-y">
              {invitations.map((invitation) => (
                <li
                  key={invitation.id}
                  aria-label={invitation.email}
                  className="flex flex-col gap-3 px-6 py-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="grid min-w-0 gap-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="break-all font-medium">{invitation.email}</span>
                      <Badge variant="secondary">{invitation.role}</Badge>
                    </div>
                    <p className="text-sm text-muted-foreground">
                      期限 <time dateTime={invitation.expiresAt}>{invitation.expiresAtLabel}</time>・招待した人{" "}
                      {invitation.inviterName}
                    </p>
                  </div>
                  <div className="flex shrink-0 gap-2">
                    <CopyButton
                      text={() => invitationUrl(invitation.id)}
                      label="リンクをコピー"
                      ariaLabel={`${invitation.email} の招待のリンクをコピー`}
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => cancel(invitation.id)}
                      disabled={pendingId === invitation.id}
                      aria-label={`${invitation.email} の招待を取り消す`}
                    >
                      取り消す
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
