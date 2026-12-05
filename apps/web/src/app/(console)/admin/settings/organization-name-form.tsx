"use client";

import { useId, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { renameOrganizationSchema } from "@/features/admin/schema";
import { renameOrganization } from "./actions";

// チーム名の欄と「保存」。入力は Server Action と同じ zod のスキーマで先に確かめる。

export function OrganizationNameForm({ name }: { name: string }) {
  const inputId = useId();
  const errorId = useId();
  const [value, setValue] = useState(name);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [pending, startTransition] = useTransition();

  function submit() {
    setSaved(false);
    const parsed = renameOrganizationSchema.safeParse({ name: value });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? null);
      return;
    }
    setError(null);
    startTransition(async () => {
      const result = await renameOrganization(parsed.data);
      if (!result.ok) {
        setError(result.message);
        return;
      }
      setValue(result.name);
      setSaved(true);
    });
  }

  return (
    <form
      noValidate
      className="grid max-w-md gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <div className="grid gap-2">
        <Label htmlFor={inputId}>チーム名</Label>
        <Input
          id={inputId}
          name="name"
          value={value}
          onChange={(event) => {
            setValue(event.target.value);
            setSaved(false);
          }}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
        />
        {error && (
          <p id={errorId} role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={pending}>
          保存
        </Button>
        <p role="status" className="text-sm text-muted-foreground">
          {saved ? "保存しました" : ""}
        </p>
      </div>
    </form>
  );
}
