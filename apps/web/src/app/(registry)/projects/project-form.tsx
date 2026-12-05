"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useId, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { toInvalidResult } from "@/features/registration/errors";
import { type ProjectField, projectInputSchema } from "@/features/registration/schema";
import type { FieldErrors } from "@/features/registration/types";
import { FieldError } from "../_components/field-error";
import type { ProjectActionResult } from "./actions";
import type { ProjectClientOption } from "./form-options";

// 案件の登録・編集のフォーム（docs/designdoc/registration.md の「画面」の `/projects/new`・`/projects/<id>/edit`）。
// クライアントを選ぶと、相手の選択肢がそのクライアントの相手だけになる。入力は保存に失敗しても残す。

export type ProjectFormValues = { clientId: string; name: string; summary: string; contactIds: string[] };

export function ProjectForm({
  clients,
  defaultValues,
  action,
  cancelHref,
}: {
  clients: ProjectClientOption[];
  /** 編集では今の値、登録では `clientId` だけ（#29 の仮の案件から埋める余地を残す） */
  defaultValues: ProjectFormValues;
  /** `createProject` か、`updateProject.bind(null, id)` */
  action: (input: unknown) => Promise<ProjectActionResult>;
  cancelHref: string;
}) {
  const router = useRouter();
  const id = useId();
  const [values, setValues] = useState(defaultValues);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors<ProjectField>>({});
  const [pending, startTransition] = useTransition();

  const client = clients.find((option) => option.id === values.clientId);
  const fieldId = (field: ProjectField) => `${id}-${field}`;
  const errorId = (field: ProjectField) => `${id}-${field}-error`;
  const describedBy = (field: ProjectField) => (fieldErrors[field] ? errorId(field) : undefined);

  function selectClient(clientId: string) {
    // 別のクライアントの相手は選べないので、選び直してもらう
    const contactIds = clients.find((option) => option.id === clientId)?.contacts.map((contact) => contact.id) ?? [];
    setValues((current) => ({
      ...current,
      clientId,
      contactIds: current.contactIds.filter((contactId) => contactIds.includes(contactId)),
    }));
  }

  function toggleContact(contactId: string, checked: boolean) {
    setValues((current) => ({
      ...current,
      contactIds: checked
        ? [...current.contactIds, contactId]
        : current.contactIds.filter((selected) => selected !== contactId),
    }));
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = projectInputSchema.safeParse(values);
    if (!parsed.success) {
      setFieldErrors(toInvalidResult<ProjectField>(parsed.error).fieldErrors);
      return;
    }
    startTransition(async () => {
      const result = await action(values);
      if (!result.ok) {
        setFieldErrors(result.fieldErrors);
        return;
      }
      router.push(`/projects/${result.id}`);
    });
  }

  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-6">
      <div className="grid gap-2">
        <Label htmlFor={fieldId("clientId")}>クライアント</Label>
        <NativeSelect
          id={fieldId("clientId")}
          name="clientId"
          value={values.clientId}
          onChange={(event) => selectClient(event.target.value)}
          aria-invalid={fieldErrors.clientId ? true : undefined}
          aria-describedby={describedBy("clientId")}
          className="min-w-60"
        >
          <NativeSelectOption value="">選んでください</NativeSelectOption>
          {clients.map((option) => (
            <NativeSelectOption key={option.id} value={option.id}>
              {option.name}
            </NativeSelectOption>
          ))}
        </NativeSelect>
        <FieldError id={errorId("clientId")} message={fieldErrors.clientId} />
      </div>

      <div className="grid gap-2">
        <Label htmlFor={fieldId("name")}>名前</Label>
        <Input
          id={fieldId("name")}
          name="name"
          value={values.name}
          onChange={(event) => setValues((current) => ({ ...current, name: event.target.value }))}
          aria-invalid={fieldErrors.name ? true : undefined}
          aria-describedby={describedBy("name")}
        />
        <FieldError id={errorId("name")} message={fieldErrors.name} />
      </div>

      <div className="grid gap-2">
        <Label htmlFor={fieldId("summary")}>概要（任意）</Label>
        <Textarea
          id={fieldId("summary")}
          name="summary"
          rows={4}
          value={values.summary}
          onChange={(event) => setValues((current) => ({ ...current, summary: event.target.value }))}
          aria-invalid={fieldErrors.summary ? true : undefined}
          aria-describedby={describedBy("summary")}
        />
        <FieldError id={errorId("summary")} message={fieldErrors.summary} />
      </div>

      <fieldset className="grid gap-2" aria-describedby={describedBy("contactIds")}>
        <legend className="mb-2 text-sm font-medium">相手</legend>
        {!client ? (
          <p className="text-sm text-muted-foreground">クライアントを選ぶと、そのクライアントの相手を選べます</p>
        ) : client.contacts.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            このクライアントに相手が登録されていません。
            <Link
              href={`/contacts/new?clientId=${client.id}`}
              className="ml-1 font-medium text-primary underline-offset-4 hover:underline"
            >
              相手を登録
            </Link>
          </p>
        ) : (
          <ul className="grid gap-2">
            {client.contacts.map((contact) => (
              <li key={contact.id} className="flex items-center gap-2">
                <input
                  type="checkbox"
                  id={`${id}-contact-${contact.id}`}
                  name="contactIds"
                  value={contact.id}
                  checked={values.contactIds.includes(contact.id)}
                  onChange={(event) => toggleContact(contact.id, event.target.checked)}
                  className="size-4 accent-primary"
                />
                <Label htmlFor={`${id}-contact-${contact.id}`} className="font-normal">
                  {contact.name}
                  {contact.title && <span className="text-muted-foreground">（{contact.title}）</span>}
                </Label>
              </li>
            ))}
          </ul>
        )}
        <FieldError id={errorId("contactIds")} message={fieldErrors.contactIds} />
      </fieldset>

      <div className="flex gap-2">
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
