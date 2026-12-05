import "server-only";
import { cookies } from "next/headers";
import { DEFAULT_LOCALE, LANG_COOKIE, type Locale, parseLocale, pickMessages } from "./messages";

// Server Component 用（docs/designdoc/demo-english.md の「言語の決め方」）。
// 言語は Cookie bellup_lang で決まり、なければ日本語。Cookie は src/proxy.ts が ?lang= から書く。

/** いまのリクエストの言語。Cookie がない・ja と en 以外なら ja */
export async function getLocale(): Promise<Locale> {
  return parseLocale((await cookies()).get(LANG_COOKIE)?.value) ?? DEFAULT_LOCALE;
}

/** いまのリクエストの言語の辞書（defineMessages で作ったもの）を返す */
export async function getMessages<M>(messages: { ja: M; en: M }): Promise<M> {
  return pickMessages(messages, await getLocale());
}
