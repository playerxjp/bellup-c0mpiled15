"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useId, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import type { ContactField, ContactFormInput } from "@/features/registration/schema";
import type { FieldErrors } from "@/features/registration/types";
import { FieldError } from "../_components/field-error";
import type { ContactFormResult } from "./actions";

/**
 * 相手の登録・編集のフォーム。`action` は `createContact` か `updateContact.bind(null, id)`。
 * 保存できたら相手の詳細に移る。入力が不正・重複・案件に入っている相手のクライアントの変更なら
 * 欄の下に理由を出し、入力は残す（フォームを送り直さない）。
 */
export function ContactForm({
  action,
  clients,
  defaultValues,
  cancelHref,
}: {
  action: (input: ContactFormInput) => Promise<ContactFormResult>;
  /** クライアントの選択肢（名前順） */
  clients: { id: string; name: string }[];
  defaultValues?: Partial<ContactFormInput>;
  cancelHref: string;
}) {
  const id = useId();
  const router = useRouter();
  const [errors, setErrors] = useState<FieldErrors<ContactField>>({});
  const [pending, startTransition] = useTransition();

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const input: ContactFormInput = {
      clientId: String(form.get("clientId") ?? ""),
      name: String(form.get("name") ?? ""),
      title: String(form.get("title") ?? ""),
      email: String(form.get("email") ?? ""),
    };
    startTransition(async () => {
      const result = await action(input);
      if (result.ok) {
        router.push(`/contacts/${result.id}`);
        return;
      }
      setErrors(result.fieldErrors);
    });
  }

  /** 欄の id と、理由があれば aria の属性 */
  function fieldProps(field: ContactField) {
    return {
      id: `${id}-${field}`,
      name: field,
      "aria-invalid": errors[field] ? true : undefined,
      "aria-describedby": errors[field] ? `${id}-${field}-error` : undefined,
    };
  }

  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-6">
      <div className="grid gap-2">
        <Label htmlFor={`${id}-clientId`}>クライアント</Label>
        <NativeSelect {...fieldProps("clientId")} defaultValue={defaultValues?.clientId ?? ""} className="min-w-60">
          <NativeSelectOption value="">選んでください</NativeSelectOption>
          {clients.map((client) => (
            <NativeSelectOption key={client.id} value={client.id}>
              {client.name}
            </NativeSelectOption>
          ))}
        </NativeSelect>
        <FieldError id={`${id}-clientId-error`} message={errors.clientId} />
      </div>
      <div className="grid gap-2">
        <Label htmlFor={`${id}-name`}>名前</Label>
        <Input {...fieldProps("name")} defaultValue={defaultValues?.name ?? ""} autoComplete="off" />
        <FieldError id={`${id}-name-error`} message={errors.name} />
      </div>
      <div className="grid gap-2">
        <Label htmlFor={`${id}-title`}>立場（任意）</Label>
        <Input {...fieldProps("title")} defaultValue={defaultValues?.title ?? ""} autoComplete="off" />
        <FieldError id={`${id}-title-error`} message={errors.title} />
      </div>
      <div className="grid gap-2">
        <Label htmlFor={`${id}-email`}>メールアドレス（任意）</Label>
        <Input {...fieldProps("email")} type="email" defaultValue={defaultValues?.email ?? ""} autoComplete="off" />
        <FieldError id={`${id}-email-error`} message={errors.email} />
      </div>
      <div className="flex flex-col gap-2 sm:flex-row">
        <Button type="submit" disabled={pending}>
          保存
        </Button>
        <Button asChild variant="outline">
          <Link href={cancelHref}>キャンセル</Link>
        </Button>
      </div>
    </form>
  );
}
