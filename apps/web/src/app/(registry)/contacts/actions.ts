"use server";

import { revalidatePath } from "next/cache";
import { notFound, redirect } from "next/navigation";
import * as contacts from "@/features/registration/contacts";
import { toInvalidResult } from "@/features/registration/errors";
import { type ContactField, contactInputSchema, REGISTRATION_MESSAGES } from "@/features/registration/schema";
import type { ContactMutationResult } from "@/features/registration/types";
import { prisma } from "@/server/db";
import { requireRegistryActionContext } from "../_lib/context";

// 相手の Server Action（docs/designdoc/registration.md の「API」）。
// どれも 認可（requireRegistryContext）→ zod で検証 → src/features/registration/ の関数 の順にする。
// not_found（相手や選んだクライアントが同じ組織にない）は notFound()。成功したら revalidatePath する。

/** 画面に返す作成・編集の結果。`not_found` は `notFound()` にするので返さない */
export type ContactFormResult = Exclude<ContactMutationResult, { reason: "not_found" }>;

/** 相手の詳細と、相手を並べるクライアントの一覧・詳細（件数）を更新する */
function revalidateContact(id: string, clientId: string) {
  revalidatePath(`/contacts/${id}`);
  revalidatePath("/clients");
  revalidatePath(`/clients/${clientId}`);
}

export async function createContact(input: unknown): Promise<ContactFormResult> {
  const actor = await requireRegistryActionContext();
  const parsed = contactInputSchema.safeParse(input);
  if (!parsed.success) return toInvalidResult<ContactField>(parsed.error);

  const result = await contacts.createContact(prisma, actor, parsed.data);
  if (!result.ok && result.reason === "not_found") notFound();
  if (result.ok) revalidateContact(result.id, parsed.data.clientId);
  return result;
}

export async function updateContact(id: string, input: unknown): Promise<ContactFormResult> {
  const actor = await requireRegistryActionContext();
  if (typeof id !== "string") notFound();
  const parsed = contactInputSchema.safeParse(input);
  if (!parsed.success) return toInvalidResult<ContactField>(parsed.error);

  const result = await contacts.updateContact(prisma, actor, id, parsed.data);
  if (!result.ok && result.reason === "not_found") notFound();
  if (result.ok) revalidateContact(result.id, parsed.data.clientId);
  return result;
}

/** 削除できたらクライアントの詳細に移る。この相手しかいない案件があれば理由を返す（DeleteDialog が表示する） */
export async function deleteContact(id: string): Promise<{ message: string } | undefined> {
  const { organizationId } = await requireRegistryActionContext();
  if (typeof id !== "string") notFound();

  const result = await contacts.deleteContact(prisma, organizationId, id);
  if (!result.ok) {
    if (result.reason === "not_found") notFound();
    return { message: REGISTRATION_MESSAGES.lastContactOfProject(result.projectNames) };
  }
  revalidateContact(id, result.clientId);
  redirect(`/clients/${result.clientId}`);
}
