"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useId, useState, useTransition } from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { INVITATION_MESSAGES } from "@/features/admin/invitations";
import type { MemberRole } from "@/features/admin/schema";
import { createInvitation, type InvitationFieldErrors } from "./actions";
import { CopyButton } from "./copy-button";
import { invitationUrl } from "./invitation-link";

/**
 * 招待の欄（メールアドレス・役割）と「招待のリンクを作る」。`roles` は招待できる役割（`allowedInviteRoles`）。
 * 作れたらリンクと「コピー」を出す。入力が不正・拒否なら欄の下に理由を出し、入力は残す。
 */
export function InvitationForm({ roles }: { roles: MemberRole[] }) {
  const id = useId();
  const router = useRouter();
  const [errors, setErrors] = useState<InvitationFieldErrors>({});
  const [createdUrl, setCreatedUrl] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const input = { email: String(form.get("email") ?? ""), role: String(form.get("role") ?? "") };
    setCreatedUrl(null);
    startTransition(async () => {
      const result = await createInvitation(input);
      if (result.ok) {
        setErrors({});
        setCreatedUrl(invitationUrl(result.invitationId));
        formElement.reset();
        router.refresh();
        return;
      }
      if (result.reason === "invalid") {
        setErrors(result.fieldErrors ?? {});
        return;
      }
      setErrors({ email: INVITATION_MESSAGES.reasons[result.reason] });
    });
  }

  return (
    <div className="grid gap-6">
      <form onSubmit={onSubmit} noValidate className="grid gap-4 sm:grid-cols-[1fr_auto_auto] sm:items-start">
        <div className="grid gap-2">
          <Label htmlFor={`${id}-email`}>メールアドレス</Label>
          <Input
            id={`${id}-email`}
            name="email"
            type="email"
            autoComplete="off"
            aria-invalid={errors.email ? true : undefined}
            aria-describedby={errors.email ? `${id}-email-error` : undefined}
          />
          {errors.email && (
            <p id={`${id}-email-error`} role="alert" className="text-sm text-destructive">
              {errors.email}
            </p>
          )}
        </div>
        <div className="grid gap-2">
          <Label htmlFor={`${id}-role`}>役割</Label>
          <NativeSelect
            id={`${id}-role`}
            name="role"
            defaultValue="member"
            aria-invalid={errors.role ? true : undefined}
            aria-describedby={errors.role ? `${id}-role-error` : undefined}
          >
            {roles.map((role) => (
              <NativeSelectOption key={role} value={role}>
                {role}
              </NativeSelectOption>
            ))}
          </NativeSelect>
          {errors.role && (
            <p id={`${id}-role-error`} role="alert" className="text-sm text-destructive">
              {errors.role}
            </p>
          )}
        </div>
        <Button type="submit" disabled={pending} className="sm:mt-[1.375rem]">
          招待のリンクを作る
        </Button>
      </form>
      {createdUrl && (
        <Alert>
          <AlertTitle>{INVITATION_MESSAGES.created}</AlertTitle>
          <AlertDescription className="grid gap-2">
            <Label htmlFor={`${id}-link`} className="sr-only">
              招待のリンク
            </Label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Input id={`${id}-link`} value={createdUrl} readOnly onFocus={(event) => event.currentTarget.select()} />
              <CopyButton text={createdUrl} label="コピー" />
            </div>
          </AlertDescription>
        </Alert>
      )}
    </div>
  );
}
