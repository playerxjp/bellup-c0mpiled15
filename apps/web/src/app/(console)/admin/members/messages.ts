import type { AdminFailureReason } from "@/features/admin/types";

// メンバーの画面の理由の文（docs/designdoc/admin-console.md の「画面」の /admin/members）。
// 役割の変更と外す操作で文が違うものがあるので、操作ごとに分ける。

type MemberActionReason = Extract<AdminFailureReason, "invalid" | "not_found" | "last_owner" | "owner_only" | "self">;

const COMMON: Record<"invalid" | "not_found", string> = {
  invalid: "役割を選んでください",
  not_found: "メンバーが見つかりません。画面を読み込み直してください",
};

const ROLE_CHANGE: Record<MemberActionReason, string> = {
  ...COMMON,
  last_owner: "最後の owner の役割は変えられません",
  owner_only: "owner の役割は owner だけが変えられます",
  // 役割の変更では返らないが、型をそろえるために置く
  self: "自分自身の役割は変えられません",
};

const REMOVAL: Record<MemberActionReason, string> = {
  ...COMMON,
  last_owner: "最後の owner は外せません",
  owner_only: "owner を外せるのは owner だけです",
  self: "自分自身は外せません",
};

/** 想定外の理由（招待の理由など）は、読み込み直しを促す文にする */
function pick(table: Record<MemberActionReason, string>, reason: AdminFailureReason): string {
  return reason in table ? table[reason as MemberActionReason] : COMMON.not_found;
}

export function roleChangeMessage(reason: AdminFailureReason): string {
  return pick(ROLE_CHANGE, reason);
}

export function removalMessage(reason: AdminFailureReason): string {
  return pick(REMOVAL, reason);
}

export function removeConfirmMessage(name: string): string {
  return `${name}さんをチームから外しますか`;
}
