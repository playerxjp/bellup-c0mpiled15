"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { decideRemoval, decideRoleChange, loadMembers, toMemberActionReason } from "@/features/admin/members";
import { changeMemberRoleSchema, removeMemberSchema } from "@/features/admin/schema";
import type { AdminDecision } from "@/features/admin/types";
import { auth } from "@/server/auth";
import { type ActiveMembership, ADMIN_ROLES, requireActiveRole } from "@/server/auth/context";
import { prisma } from "@/server/db";

// メンバーの Server Action（docs/designdoc/admin-console.md の「API」）。
// どれも 認可（requireActiveRole。member なら forbidden を投げる）→ zod で検証 → features/admin/members.ts の規則
// → Better Auth の organization の API（headers と organizationId を付ける）の順にする。
// Better Auth の拒否は toMemberActionReason で同じ理由に読み替え、読み替えられないものはそのまま投げる（error.tsx）。

export type MemberActionResult = AdminDecision;

const MEMBERS_PATH = "/admin/members";

/** いまの組織のメンバーの一覧から、操作する人と相手を探す。相手がいなければ null */
async function loadTargets(membership: ActiveMembership, memberId: string) {
  const { members, ownerCount } = await loadMembers(prisma, membership.organizationId);
  const actor = members.find((member) => member.userId === membership.userId);
  const target = members.find((member) => member.id === memberId);
  // requireActiveRole を通った人は必ずメンバーだが、直前に外された場合は相手が見つからないものとして扱う
  if (!actor || !target) return null;
  return { actor, target, ownerCount };
}

/** Better Auth の API を呼び、拒否を理由に読み替える */
async function callBetterAuth(call: () => Promise<unknown>): Promise<MemberActionResult> {
  try {
    await call();
  } catch (error) {
    const reason = toMemberActionReason(error);
    if (reason === null) throw error;
    return { ok: false, reason };
  }
  revalidatePath(MEMBERS_PATH);
  return { ok: true };
}

export async function changeMemberRole(input: unknown): Promise<MemberActionResult> {
  const membership = await requireActiveRole(ADMIN_ROLES);
  const parsed = changeMemberRoleSchema.safeParse(input);
  if (!parsed.success) return { ok: false, reason: "invalid" };

  const targets = await loadTargets(membership, parsed.data.memberId);
  if (!targets) return { ok: false, reason: "not_found" };
  const { actor, target, ownerCount } = targets;

  const decision = decideRoleChange({
    actorRole: membership.role,
    actorMemberId: actor.id,
    target: { id: target.id, role: target.role },
    newRole: parsed.data.role,
    ownerCount,
  });
  if (!decision.ok) return decision;
  if (target.role === parsed.data.role) return { ok: true };

  return callBetterAuth(async () =>
    auth.api.updateMemberRole({
      headers: await headers(),
      body: { memberId: target.id, role: parsed.data.role, organizationId: membership.organizationId },
    }),
  );
}

export async function removeMember(input: unknown): Promise<MemberActionResult> {
  const membership = await requireActiveRole(ADMIN_ROLES);
  const parsed = removeMemberSchema.safeParse(input);
  if (!parsed.success) return { ok: false, reason: "invalid" };

  const targets = await loadTargets(membership, parsed.data.memberId);
  if (!targets) return { ok: false, reason: "not_found" };
  const { actor, target, ownerCount } = targets;

  const decision = decideRemoval({
    actorRole: membership.role,
    actorMemberId: actor.id,
    target: { id: target.id, role: target.role },
    ownerCount,
  });
  if (!decision.ok) return decision;

  return callBetterAuth(async () =>
    auth.api.removeMember({
      headers: await headers(),
      body: { memberIdOrEmail: target.id, organizationId: membership.organizationId },
    }),
  );
}
