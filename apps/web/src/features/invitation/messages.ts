import { TOO_MANY_ATTEMPTS_MESSAGE } from "../login/messages";

// 招待を受けるページの文（docs/designdoc/admin-console.md の「画面」の /invite/<id>）。
// 試行が多すぎるときの文は /login と同じものを使う。

export const UNUSABLE_INVITATION_MESSAGE = "この招待は使えません。管理者にもう一度招待を頼んでください";
export const ALREADY_REGISTERED_MESSAGE = "このメールアドレスはすでに登録されています。ログインしてください";
export const SIGN_UP_FAILED_MESSAGE = "アカウントを作れませんでした。時間をおいてもう一度お試しください";
export const JOIN_FAILED_MESSAGE = "参加できませんでした。時間をおいてもう一度お試しください";

/** Better Auth のクライアントが返す失敗（`error`）のうち、文を決めるのに使うもの */
export type AuthClientFailure = { status?: number; code?: string };

/**
 * `/api/auth/sign-up/email` の失敗から、利用者に見せる文を決める。
 * - 429: 試行の制限（1 分 5 回、IP ごと）
 * - `INVITATION_REQUIRED`（403）: 保留中で期限内の招待が無い。ページを開いたあとに取り消された場合など
 * - `USER_ALREADY_EXISTS*`（422）: そのメールアドレスのアカウントがすでにある
 */
export function signUpErrorMessage(error: AuthClientFailure): string {
  if (error.status === 429) return TOO_MANY_ATTEMPTS_MESSAGE;
  if (error.code === "INVITATION_REQUIRED") return UNUSABLE_INVITATION_MESSAGE;
  if (error.code?.startsWith("USER_ALREADY_EXISTS")) return ALREADY_REGISTERED_MESSAGE;
  return SIGN_UP_FAILED_MESSAGE;
}

/**
 * `/api/auth/organization/accept-invitation`・`set-active` の失敗から、利用者に見せる文を決める。
 * `INVITATION_NOT_FOUND` は招待が無い・期限切れ・取り消し済み・使用済みのとき。
 */
export function joinErrorMessage(error: AuthClientFailure): string {
  if (error.status === 429) return TOO_MANY_ATTEMPTS_MESSAGE;
  if (error.code === "INVITATION_NOT_FOUND") return UNUSABLE_INVITATION_MESSAGE;
  return JOIN_FAILED_MESSAGE;
}
