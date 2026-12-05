"use server";

import { revalidatePath } from "next/cache";
import { notFound, redirect } from "next/navigation";
import { toInvalidResult } from "@/features/registration/errors";
import { type SourceField, sourceInputSchema } from "@/features/registration/schema";
import * as sources from "@/features/registration/sources";
import type { FieldErrors } from "@/features/registration/types";
import { prisma } from "@/server/db";
import { requireRegistryActionContext } from "../_lib/context";

// 資料の作成・編集・削除（docs/designdoc/registration.md の「API」）。
// どれも 認可 → zod の検証 → src/features/registration/ の呼び出し → revalidatePath の順にする。

/** 画面に返す結果。`not_found` は `notFound()` を呼ぶので返さない */
export type SourceActionResult = { ok: true; id: string } | { ok: false; fieldErrors: FieldErrors<SourceField> };

/** 資料の件数と本文の合計は案件の詳細に、資料の件数はクライアントの詳細に出る */
function revalidateSource(id: string) {
  revalidatePath("/clients", "layout");
  revalidatePath("/projects", "layout");
  revalidatePath(`/sources/${id}`, "layout");
}

/** 案件は作成のときだけ受け取る（登録した後で別の案件に移せない） */
export async function createSource(projectId: string, input: unknown): Promise<SourceActionResult> {
  const actor = await requireRegistryActionContext();
  const parsed = sourceInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, fieldErrors: toInvalidResult<SourceField>(parsed.error).fieldErrors };

  const result = await sources.createSource(prisma, actor, projectId, parsed.data);
  if (!result.ok) {
    if (result.reason === "not_found") notFound();
    return { ok: false, fieldErrors: result.fieldErrors };
  }
  revalidateSource(result.id);
  return { ok: true, id: result.id };
}

export async function updateSource(id: string, input: unknown): Promise<SourceActionResult> {
  const actor = await requireRegistryActionContext();
  const parsed = sourceInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, fieldErrors: toInvalidResult<SourceField>(parsed.error).fieldErrors };

  const result = await sources.updateSource(prisma, actor, id, parsed.data);
  if (!result.ok) {
    if (result.reason === "not_found") notFound();
    return { ok: false, fieldErrors: result.fieldErrors };
  }
  revalidateSource(result.id);
  return { ok: true, id: result.id };
}

/** 削除できたら案件の詳細に移る */
export async function deleteSource(id: string): Promise<{ message: string } | undefined> {
  const { organizationId } = await requireRegistryActionContext();
  const result = await sources.deleteSource(prisma, organizationId, id);
  if (!result.ok) notFound();
  revalidateSource(id);
  redirect(`/projects/${result.projectId}`);
}
