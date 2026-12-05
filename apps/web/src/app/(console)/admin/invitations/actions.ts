"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { type InvitationFailureReason, isOrganizationInvitation } from "@/features/admin/invitations";
import { allowedInviteRoles, toMemberActionReason } from "@/features/admin/members";
import { cancelInvitationSchema, createInvitationSchema } from "@/features/admin/schema";
import { auth } from "@/server/auth";
import { ADMIN_ROLES, requireActiveRole } from "@/server/auth/context";
import { prisma } from "@/server/db";

// 招待の Server Action（docs/designdoc/admin-console.md の「API」）。
// どれも 認可（requireActiveRole）→ zod で検証 → src/features/admin/ の規則 → Better Auth の API の順にする。
// Better Auth の拒否は toMemberActionReason で読み替え、知らないものはそのまま投げる（error.tsx で扱う）。

const PAGE_PATH = "/admin/invitations";

export type InvitationFieldErrors = { email?: string; role?: string };

export type CreateInvitationResult =
  | { ok: true; invitationId: string }
  | { ok: false; reason: InvitationFailureReason; fieldErrors?: InvitationFieldErrors };

export type CancelInvitationResult = { ok: true } | { ok: false; reason: "invalid" | "not_found" };

/** 招待を作る。メールは送らない（sendInvitationEmail を設定していない）。画面が `invitationPath(invitationId)` でリンクを組み立てる */
export async function createInvitation(input: unknown): Promise<CreateInvitationResult> {
  const membership = await requireActiveRole(ADMIN_ROLES);
  const parsed = createInvitationSchema.safeParse(input);
  if (!parsed.success) {
    const fieldErrors: InvitationFieldErrors = {};
    for (const issue of parsed.error.issues) {
      const field = issue.path[0];
      if ((field === "email" || field === "role") && !fieldErrors[field]) fieldErrors[field] = issue.message;
    }
    return { ok: false, reason: "invalid", fieldErrors };
  }

  const { email, role } = parsed.data;
  if (!allowedInviteRoles(membership.role).includes(role)) return { ok: false, reason: "owner_only" };

  try {
    const invitation = await auth.api.createInvitation({
      headers: await headers(),
      body: { email, role, organizationId: membership.organizationId },
    });
    revalidatePath(PAGE_PATH);
    return { ok: true, invitationId: invitation.id };
  } catch (error) {
    const reason = toMemberActionReason(error);
    if (reason === "already_member" || reason === "already_invited" || reason === "owner_only") {
      return { ok: false, reason };
    }
    throw error;
  }
}

/** 保留中の招待を取り消す。いまの組織の招待でなければ `not_found` */
export async function cancelInvitation(input: unknown): Promise<CancelInvitationResult> {
  const membership = await requireActiveRole(ADMIN_ROLES);
  const parsed = cancelInvitationSchema.safeParse(input);
  if (!parsed.success) return { ok: false, reason: "invalid" };

  const { invitationId } = parsed.data;
  if (!(await isOrganizationInvitation(prisma, membership.organizationId, invitationId))) {
    return { ok: false, reason: "not_found" };
  }

  try {
    await auth.api.cancelInvitation({ headers: await headers(), body: { invitationId } });
  } catch (error) {
    if (toMemberActionReason(error) === "not_found") return { ok: false, reason: "not_found" };
    throw error;
  }
  revalidatePath(PAGE_PATH);
  return { ok: true };
}
