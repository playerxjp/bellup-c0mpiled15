"use server";

import { revalidatePath } from "next/cache";
import { notFound, redirect } from "next/navigation";
import { toInvalidResult } from "@/features/registration/errors";
import * as projects from "@/features/registration/projects";
import { type ProjectField, projectInputSchema, REGISTRATION_MESSAGES } from "@/features/registration/schema";
import type { FieldErrors } from "@/features/registration/types";
import { prisma } from "@/server/db";
import { requireRegistryActionContext } from "../_lib/context";

// 案件の作成・編集・削除（docs/designdoc/registration.md の「API」）。
// どれも 認可 → zod の検証 → src/features/registration/ の呼び出し → revalidatePath の順にする。

/** 画面に返す結果。`not_found` は `notFound()` を呼ぶので返さない */
export type ProjectActionResult = { ok: true; id: string } | { ok: false; fieldErrors: FieldErrors<ProjectField> };

/** 案件の件数・資料の件数はクライアントの一覧と詳細にも出るので、`/clients` の下をまとめて更新する */
function revalidateProject(id: string) {
  revalidatePath("/clients", "layout");
  revalidatePath(`/projects/${id}`, "layout");
}

export async function createProject(input: unknown): Promise<ProjectActionResult> {
  const actor = await requireRegistryActionContext();
  const parsed = projectInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, fieldErrors: toInvalidResult<ProjectField>(parsed.error).fieldErrors };

  const result = await projects.createProject(prisma, actor, parsed.data);
  if (!result.ok) {
    if (result.reason === "not_found") notFound();
    return { ok: false, fieldErrors: result.fieldErrors };
  }
  revalidateProject(result.id);
  return { ok: true, id: result.id };
}

export async function updateProject(id: string, input: unknown): Promise<ProjectActionResult> {
  const actor = await requireRegistryActionContext();
  const parsed = projectInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, fieldErrors: toInvalidResult<ProjectField>(parsed.error).fieldErrors };

  const result = await projects.updateProject(prisma, actor, id, parsed.data);
  if (!result.ok) {
    if (result.reason === "not_found") notFound();
    return { ok: false, fieldErrors: result.fieldErrors };
  }
  revalidateProject(result.id);
  return { ok: true, id: result.id };
}

/** 削除できたらクライアントの詳細に移る。資料が残っていれば理由を返す */
export async function deleteProject(id: string): Promise<{ message: string } | undefined> {
  const { organizationId } = await requireRegistryActionContext();
  const result = await projects.deleteProject(prisma, organizationId, id);
  if (!result.ok) {
    if (result.reason === "not_found") notFound();
    return { message: REGISTRATION_MESSAGES.projectHasSources };
  }
  revalidateProject(id);
  redirect(`/clients/${result.clientId}`);
}
