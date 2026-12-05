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
import { SOURCE_BODY_MAX_LENGTH, type SourceField, sourceInputSchema } from "@/features/registration/schema";
import type { FieldErrors } from "@/features/registration/types";
import type { SourceKind } from "@/features/reply-draft/schema";
import { cn } from "@/lib/utils";
import { SOURCE_KIND_LABELS } from "../../reply/messages";
import { FieldError } from "../_components/field-error";
import type { SourceActionResult } from "./actions";

// 資料の登録・編集のフォーム（docs/designdoc/registration.md の「画面」の `/sources/new`・`/sources/<id>/edit`）。
// 案件は変えられない（表示だけ）。本文のいまの文字数を出す。入力は保存に失敗しても残す。

export type SourceFormValues = { kind: SourceKind | ""; name: string; body: string };

const KINDS = Object.keys(SOURCE_KIND_LABELS) as SourceKind[];
const count = (value: number) => value.toLocaleString("en-US");

export function SourceForm({
  project,
  defaultValues,
  action,
  cancelHref,
}: {
  project: { id: string; name: string };
  defaultValues: SourceFormValues;
  /** `createSource.bind(null, projectId)` か、`updateSource.bind(null, id)` */
  action: (input: unknown) => Promise<SourceActionResult>;
  cancelHref: string;
}) {
  const router = useRouter();
  const id = useId();
  const [values, setValues] = useState(defaultValues);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors<SourceField>>({});
  const [pending, startTransition] = useTransition();

  const fieldId = (field: SourceField) => `${id}-${field}`;
  const errorId = (field: SourceField) => `${id}-${field}-error`;
  const describedBy = (field: SourceField, extra?: string) =>
    [extra, fieldErrors[field] ? errorId(field) : undefined].filter(Boolean).join(" ") || undefined;

  // 保存するときと同じく、前後の空白を除いて数える
  const bodyLength = values.body.trim().length;

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const input = { ...values, kind: values.kind || undefined };
    const parsed = sourceInputSchema.safeParse(input);
    if (!parsed.success) {
      setFieldErrors(toInvalidResult<SourceField>(parsed.error).fieldErrors);
      return;
    }
    startTransition(async () => {
      const result = await action(input);
      if (!result.ok) {
        setFieldErrors(result.fieldErrors);
        return;
      }
      router.push(`/sources/${result.id}`);
    });
  }

  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-6">
      <div className="grid gap-2 text-sm">
        <span className="font-medium">案件</span>
        <span className="break-all" data-testid="source-project">
          {project.name}
        </span>
      </div>

      <div className="grid gap-2">
        <Label htmlFor={fieldId("kind")}>種類</Label>
        <NativeSelect
          id={fieldId("kind")}
          name="kind"
          value={values.kind}
          onChange={(event) => setValues((current) => ({ ...current, kind: event.target.value as SourceKind | "" }))}
          aria-invalid={fieldErrors.kind ? true : undefined}
          aria-describedby={describedBy("kind")}
          className="min-w-48"
        >
          <NativeSelectOption value="">選んでください</NativeSelectOption>
          {KINDS.map((kind) => (
            <NativeSelectOption key={kind} value={kind}>
              {SOURCE_KIND_LABELS[kind]}
            </NativeSelectOption>
          ))}
        </NativeSelect>
        <FieldError id={errorId("kind")} message={fieldErrors.kind} />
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
        <Label htmlFor={fieldId("body")}>本文</Label>
        <Textarea
          id={fieldId("body")}
          name="body"
          rows={12}
          value={values.body}
          onChange={(event) => setValues((current) => ({ ...current, body: event.target.value }))}
          aria-invalid={fieldErrors.body ? true : undefined}
          aria-describedby={describedBy("body", `${id}-body-length`)}
          className="max-h-[60vh] font-mono"
        />
        <p
          id={`${id}-body-length`}
          aria-live="polite"
          className={cn(
            "text-sm text-muted-foreground",
            bodyLength > SOURCE_BODY_MAX_LENGTH && "font-medium text-destructive",
          )}
        >
          いま {count(bodyLength)} / {count(SOURCE_BODY_MAX_LENGTH)} 文字
        </p>
        <FieldError id={errorId("body")} message={fieldErrors.body} />
      </div>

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
