import { defineMessages } from "../../i18n/messages";

// ログイン画面の文言（docs/designdoc/demo-english.md の「辞書」）。ja を正とし、en は同じキーを持つ。
export const loginMessages = defineMessages({
  ja: {
    metadataTitle: "ログイン | bellup",
    title: "ログイン",
    description: "bellup を使うには、メールアドレスとパスワードでログインしてください。",
    signedInTitle: "ログイン中",
    signedInAs: "ログイン中のメールアドレス:",
    email: "メールアドレス",
    password: "パスワード",
    submit: "ログイン",
    logout: "ログアウト",
    logoutFailed: "ログアウトできませんでした。もう一度お試しください",
    errors: {
      invalidCredentials: "メールアドレスかパスワードが違います",
      tooManyAttempts: "試行が多すぎます。1 分ほど待ってからお試しください",
      unknown: "ログインできませんでした。時間をおいてもう一度お試しください",
    },
  },
  en: {
    metadataTitle: "Sign in | bellup",
    title: "Sign in",
    description: "To use bellup, sign in with your email and password.",
    signedInTitle: "Signed in",
    signedInAs: "Signed in as:",
    email: "Email",
    password: "Password",
    submit: "Sign in",
    logout: "Sign out",
    logoutFailed: "Couldn't sign out. Please try again",
    errors: {
      invalidCredentials: "Incorrect email or password",
      tooManyAttempts: "Too many attempts. Please wait about a minute and try again",
      unknown: "Couldn't sign in. Please wait a moment and try again",
    },
  },
});

// 招待の受け入れ（features/invitation/messages.ts）が日本語の 429 の文を使っているので残す。英語化はその画面の辞書で行う
export const TOO_MANY_ATTEMPTS_MESSAGE = loginMessages.ja.errors.tooManyAttempts;

/** ログインに失敗した理由のキー。画面が loginMessages[locale].errors[key] で文にする */
export type SignInErrorKey = keyof (typeof loginMessages)["ja"]["errors"];

/**
 * `/api/auth/sign-in/email` が失敗したときの HTTP ステータスから、利用者に見せる理由のキーを決める。
 * 429 は Better Auth のログイン試行の制限（1 分 5 回）に当たったとき。
 * 401 はメールアドレスかパスワードが違うとき、400 はメールアドレスの形が正しくないとき。
 */
export function signInErrorKey(status: number | undefined): SignInErrorKey {
  if (status === 429) return "tooManyAttempts";
  if (status === 401 || status === 400) return "invalidCredentials";
  return "unknown";
}
