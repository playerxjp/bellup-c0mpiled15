"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { loginMessages } from "@/features/login/messages";
import { useMessages } from "@/i18n/client";
import { authClient } from "./auth-client";

export function LogoutButton() {
  const router = useRouter();
  const t = useMessages(loginMessages);
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);

  async function onClick() {
    setPending(true);
    setFailed(false);
    const { error } = await authClient.signOut();
    if (error) {
      setFailed(true);
      setPending(false);
      return;
    }
    // ログイン画面を描き直し、フォームを表示する
    router.refresh();
  }

  return (
    <>
      <Button type="button" variant="outline" size="sm" onClick={onClick} disabled={pending}>
        {t.logout}
      </Button>
      {failed && (
        <p role="alert" className="text-sm text-destructive">
          {t.logoutFailed}
        </p>
      )}
    </>
  );
}
