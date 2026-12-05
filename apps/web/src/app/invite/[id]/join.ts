import { type AuthClientFailure, joinErrorMessage } from "@/features/invitation/messages";
import { authClient } from "../../login/auth-client";

/**
 * ログイン中のアカウントで招待を受け、いまの組織をそのチームにする（docs/designdoc/admin-console.md の「招待」）。
 * Route Handler に掛けた試行の制限を通すため、Server Action ではなくクライアントから呼ぶ。
 * 成功なら `null`、失敗なら利用者に見せる文を返す。
 */
export async function joinInvitation(invitationId: string): Promise<string | null> {
  const accepted = await authClient.organization.acceptInvitation({ invitationId });
  if (accepted.error) return joinErrorMessage(accepted.error as AuthClientFailure);
  const organizationId = accepted.data?.member.organizationId;
  if (!organizationId) return joinErrorMessage({});
  // accept-invitation もいまの組織を切り替えるが、設計メモのとおり明示して合わせる
  const activated = await authClient.organization.setActive({ organizationId });
  if (activated.error) return joinErrorMessage(activated.error as AuthClientFailure);
  return null;
}
