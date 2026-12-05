"use server";

import { revalidatePath } from "next/cache";
import { notFound, redirect } from "next/navigation";
import * as clients from "@/features/registration/clients";
import { toInvalidResult } from "@/features/registration/errors";
import { type ClientField, clientInputSchema, REGISTRATION_MESSAGES } from "@/features/registration/schema";
import type { ClientMutationResult } from "@/features/registration/types";
import { prisma } from "@/server/db";
import { requireRegistryActionContext } from "../_lib/context";

// クライアントの Server Action（docs/designdoc/registration.md の「API」）。
// どれも 認可（requireRegistryContext）→ zod で検証 → src/features/registration/ の関数 の順にする。
// not_found は notFound()。成功したら revalidatePath し、作成・編集は { ok: true, id } を返す（画面が詳細に移る）。

/** 画面に返す作成・編集の結果。`not_found` は `notFound()` にするので返さない */
export type ClientFormResult = Exclude<ClientMutationResult, { reason: "not_found" }>;

function revalidateClient(id: string) {
  revalidatePath("/clients");
  revalidatePath(`/clients/${id}`);
}

export async function createClient(input: unknown): Promise<ClientFormResult> {
  const actor = await requireRegistryActionContext();
  const parsed = clientInputSchema.safeParse(input);
  if (!parsed.success) return toInvalidResult<ClientField>(parsed.error);

  const result = await clients.createClient(prisma, actor, parsed.data);
  if (!result.ok && result.reason === "not_found") notFound();
  if (result.ok) revalidateClient(result.id);
  return result;
}

export async function updateClient(id: string, input: unknown): Promise<ClientFormResult> {
  const actor = await requireRegistryActionContext();
  if (typeof id !== "string") notFound();
  const parsed = clientInputSchema.safeParse(input);
  if (!parsed.success) return toInvalidResult<ClientField>(parsed.error);

  const result = await clients.updateClient(prisma, actor, id, parsed.data);
  if (!result.ok && result.reason === "not_found") notFound();
  if (result.ok) revalidateClient(result.id);
  return result;
}

/** 削除できたら一覧に移る。相手か案件が残っていれば理由を返す（DeleteDialog が表示する） */
export async function deleteClient(id: string): Promise<{ message: string } | undefined> {
  const { organizationId } = await requireRegistryActionContext();
  if (typeof id !== "string") notFound();

  const result = await clients.deleteClient(prisma, organizationId, id);
  if (!result.ok) {
    if (result.reason === "not_found") notFound();
    return { message: REGISTRATION_MESSAGES.clientHasChildren(result) };
  }
  revalidateClient(id);
  redirect("/clients");
}
