"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { joinInvitation } from "./join";

/** 招待と同じメールアドレスでログイン中のとき、招待を受けてトップに移る */
export function JoinButton({ invitationId, organizationName }: { invitationId: string; organizationName: string }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onClick() {
    setPending(true);
    setError(null);
    const joinError = await joinInvitation(invitationId);
    if (joinError) {
      setError(joinError);
      setPending(false);
      return;
    }
    router.replace("/");
    router.refresh();
  }

  return (
    <div className="grid gap-4">
      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      <Button type="button" onClick={onClick} disabled={pending} className="w-full">
        {organizationName}に参加する
      </Button>
    </div>
  );
}
