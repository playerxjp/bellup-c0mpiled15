"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { acceptInvitationSignUpSchema } from "@/features/admin/schema";
import { type AuthClientFailure, signUpErrorMessage } from "@/features/invitation/messages";
import { authClient } from "../../login/auth-client";
import { joinInvitation } from "./join";

type FieldErrors = { name?: string; password?: string };

/** 招待のメールアドレスでアカウントを作り、そのまま招待を受けてトップに移る */
export function SignUpForm({ invitationId, email }: { invitationId: string; email: string }) {
  const router = useRouter();
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setError(null);
    const parsed = acceptInvitationSignUpSchema.safeParse({
      name: String(form.get("name") ?? ""),
      password: String(form.get("password") ?? ""),
    });
    if (!parsed.success) {
      const errors: FieldErrors = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0];
        if ((key === "name" || key === "password") && !errors[key]) errors[key] = issue.message;
      }
      setFieldErrors(errors);
      return;
    }
    setFieldErrors({});
    setPending(true);

    // メールアドレスは招待のもので固定（入力欄は読み取り専用）
    const { error: signUpError } = await authClient.signUp.email({
      email,
      name: parsed.data.name,
      password: parsed.data.password,
    });
    if (signUpError) {
      setError(signUpErrorMessage(signUpError as AuthClientFailure));
      setPending(false);
      return;
    }

    const joinError = await joinInvitation(invitationId);
    if (joinError) {
      // アカウントはできてログイン中になっている。描き直すと「◯◯に参加する」から続けられる
      setError(joinError);
      setPending(false);
      router.refresh();
      return;
    }
    router.replace("/");
    router.refresh();
  }

  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-4">
      <div className="grid gap-2">
        <Label htmlFor="invite-email">メールアドレス</Label>
        <Input id="invite-email" type="email" value={email} readOnly autoComplete="username" />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="invite-name">名前</Label>
        <Input
          id="invite-name"
          name="name"
          autoComplete="name"
          required
          aria-invalid={fieldErrors.name ? true : undefined}
          aria-describedby={fieldErrors.name ? "invite-name-error" : undefined}
        />
        {fieldErrors.name && (
          <p id="invite-name-error" className="text-sm text-destructive">
            {fieldErrors.name}
          </p>
        )}
      </div>
      <div className="grid gap-2">
        <Label htmlFor="invite-password">パスワード（8 文字以上）</Label>
        <Input
          id="invite-password"
          name="password"
          type="password"
          autoComplete="new-password"
          required
          aria-invalid={fieldErrors.password ? true : undefined}
          aria-describedby={fieldErrors.password ? "invite-password-error" : undefined}
        />
        {fieldErrors.password && (
          <p id="invite-password-error" className="text-sm text-destructive">
            {fieldErrors.password}
          </p>
        )}
      </div>
      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      <Button type="submit" disabled={pending} className="w-full">
        アカウントを作って参加
      </Button>
    </form>
  );
}
