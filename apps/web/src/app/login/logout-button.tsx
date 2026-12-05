"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { authClient } from "./auth-client";

export function LogoutButton() {
  const router = useRouter();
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
      <button type="button" onClick={onClick} disabled={pending}>
        ログアウト
      </button>
      {failed && (
        <p role="alert" style={{ color: "#b00020" }}>
          ログアウトできませんでした。もう一度お試しください
        </p>
      )}
    </>
  );
}
