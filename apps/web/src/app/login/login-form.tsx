"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { signInErrorMessage } from "@/features/login/messages";
import { authClient } from "./auth-client";

export function LoginForm({ next }: { next: string }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setPending(true);
    setError(null);
    const { error: signInError } = await authClient.signIn.email({
      email: String(form.get("email") ?? ""),
      password: String(form.get("password") ?? ""),
    });
    if (signInError) {
      setError(signInErrorMessage(signInError.status));
      setPending(false);
      return;
    }
    // next はサーバーで resolveNextPath を通したサイト内のパス
    router.replace(next);
    router.refresh();
  }

  return (
    <form onSubmit={onSubmit} style={{ display: "grid", gap: "0.75rem", maxWidth: "24rem" }}>
      <label style={{ display: "grid", gap: "0.25rem" }}>
        メールアドレス
        <input name="email" type="email" autoComplete="username" required />
      </label>
      <label style={{ display: "grid", gap: "0.25rem" }}>
        パスワード
        <input name="password" type="password" autoComplete="current-password" required />
      </label>
      {error && (
        <p role="alert" style={{ color: "#b00020", margin: 0 }}>
          {error}
        </p>
      )}
      <button type="submit" disabled={pending}>
        ログイン
      </button>
    </form>
  );
}
