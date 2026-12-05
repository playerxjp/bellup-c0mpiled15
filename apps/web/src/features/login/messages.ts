export const INVALID_CREDENTIALS_MESSAGE = "メールアドレスかパスワードが違います";
export const TOO_MANY_ATTEMPTS_MESSAGE = "試行が多すぎます。1 分ほど待ってからお試しください";
export const UNKNOWN_ERROR_MESSAGE = "ログインできませんでした。時間をおいてもう一度お試しください";

/**
 * `/api/auth/sign-in/email` が失敗したときの HTTP ステータスから、利用者に見せる文を決める。
 * 429 は Better Auth のログイン試行の制限（1 分 5 回）に当たったとき。
 * 401 はメールアドレスかパスワードが違うとき、400 はメールアドレスの形が正しくないとき。
 */
export function signInErrorMessage(status: number | undefined): string {
  if (status === 429) return TOO_MANY_ATTEMPTS_MESSAGE;
  if (status === 401 || status === 400) return INVALID_CREDENTIALS_MESSAGE;
  return UNKNOWN_ERROR_MESSAGE;
}
