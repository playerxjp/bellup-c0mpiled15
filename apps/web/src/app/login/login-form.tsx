"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { loginMessages, type SignInErrorKey, signInErrorKey } from "@/features/login/messages";
import { useMessages } from "@/i18n/client";
import { authClient } from "./auth-client";

export function LoginForm({ next }: { next: string }) {
  const router = useRouter();
  const t = useMessages(loginMessages);
  // 理由はキーで持ち、表示のときに辞書を引く（docs/designdoc/demo-english.md の「サーバーから返す理由」）
  const [error, setError] = useState<SignInErrorKey | null>(null);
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
      setError(signInErrorKey(signInError.status));
      setPending(false);
      return;
    }
    // next はサーバーで resolveNextPath を通したサイト内のパス
    router.replace(next);
    router.refresh();
  }

  return (
    <form onSubmit={onSubmit} className="grid gap-4">
      <div className="grid gap-2">
        <Label htmlFor="login-email">{t.email}</Label>
        <Input id="login-email" name="email" type="email" autoComplete="username" required />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="login-password">{t.password}</Label>
        <Input id="login-password" name="password" type="password" autoComplete="current-password" required />
      </div>
      {error && (
        <Alert variant="destructive">
          <AlertDescription>{t.errors[error]}</AlertDescription>
        </Alert>
      )}
      <Button type="submit" disabled={pending} className="w-full">
        {t.submit}
      </Button>
    </form>
  );
}
