"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useId, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { ClientField, ClientFormInput } from "@/features/registration/schema";
import type { FieldErrors } from "@/features/registration/types";
import { FieldError } from "../_components/field-error";
import type { ClientFormResult } from "./actions";

/**
 * クライアントの登録・編集のフォーム。`action` は `createClient` か `updateClient.bind(null, id)`。
 * 保存できたら詳細に移る。入力が不正・重複なら欄の下に理由を出し、入力は残す（フォームを送り直さない）。
 * `defaultValues` は編集の今の値。あとで返信案の記録から初期値を入れられるよう、作成でも受け取る（設計メモの #29 の申し送り）。
 */
export function ClientForm({
  action,
  defaultValues,
  cancelHref,
}: {
  action: (input: ClientFormInput) => Promise<ClientFormResult>;
  defaultValues?: Partial<ClientFormInput>;
  cancelHref: string;
}) {
  const id = useId();
  const router = useRouter();
  const [errors, setErrors] = useState<FieldErrors<ClientField>>({});
  const [pending, startTransition] = useTransition();

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const input: ClientFormInput = { name: String(form.get("name") ?? "") };
    startTransition(async () => {
      const result = await action(input);
      if (result.ok) {
        router.push(`/clients/${result.id}`);
        return;
      }
      setErrors(result.fieldErrors);
    });
  }

  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-6">
      <div className="grid gap-2">
        <Label htmlFor={`${id}-name`}>名前</Label>
        <Input
          id={`${id}-name`}
          name="name"
          defaultValue={defaultValues?.name ?? ""}
          autoComplete="off"
          aria-invalid={errors.name ? true : undefined}
          aria-describedby={errors.name ? `${id}-name-error` : undefined}
        />
        <FieldError id={`${id}-name-error`} message={errors.name} />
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
