"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { renameOrganizationSchema } from "@/features/admin/schema";
import { auth } from "@/server/auth";
import { ADMIN_ROLES, requireActiveRole } from "@/server/auth/context";

// チーム名の変更（docs/designdoc/admin-console.md の「API」の renameOrganization）。
// 認可（requireActiveRole。member なら forbidden を投げる）→ zod で検証 → Better Auth の updateOrganization の順にする。

export type RenameOrganizationResult = { ok: true; name: string } | { ok: false; reason: "invalid"; message: string };

export async function renameOrganization(input: unknown): Promise<RenameOrganizationResult> {
  const { organizationId } = await requireActiveRole(ADMIN_ROLES);
  const parsed = renameOrganizationSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, reason: "invalid", message: parsed.error.issues[0]?.message ?? "チーム名を入力してください" };
  }

  // 拒否（権限・組織が無い）は想定外なのでそのまま投げる（error.tsx）
  await auth.api.updateOrganization({
    headers: await headers(),
    body: { data: { name: parsed.data.name }, organizationId },
  });
  // ヘッダーとダッシュボードのチーム名も変わるので、全体を読み直す
  revalidatePath("/", "layout");
  return { ok: true, name: parsed.data.name };
}
