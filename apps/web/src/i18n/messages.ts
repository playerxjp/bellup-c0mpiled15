// 画面の文言の辞書（docs/designdoc/demo-english.md の「辞書」）。
// 文言は画面・機能ごとの messages.ts に defineMessages({ ja, en }) で書く。ja を正とし、en のキーの欠け・余計なキーを tsc で見つける。
// サーバーとクライアントの両方から import するので、ここではサーバー専用のものを使わない。

export const LOCALES = ["ja", "en"] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = "ja";
/** 言語を持つ Cookie。値は `en` だけ（日本語は Cookie なし）。`src/proxy.ts` が `?lang=` から書く */
export const LANG_COOKIE = "bellup_lang";

/** `ja`・`en` だけを受け、それ以外・空・未定義は null */
export function parseLocale(value: string | null | undefined): Locale | null {
  return value === "ja" || value === "en" ? value : null;
}

// 文言の値は文字列か、差し込む値を受け取って文字列を返す関数。入れ子にして画面の中で分けてもよい
// biome-ignore lint/suspicious/noExplicitAny: 差し込む値の型は辞書ごとに決まる
type MessageValue = string | ((...args: any[]) => string) | { readonly [key: string]: MessageValue };
export type Messages = { readonly [key: string]: MessageValue };

/** ja の文字列リテラルの型を string に広げ、en に同じキー・同じ引数の関数を求める */
export type Widen<T> = T extends string
  ? string
  : T extends (...args: infer A) => string
    ? (...args: A) => string
    : { readonly [K in keyof T]: Widen<T[K]> };

/**
 * ja を正とし、en が同じキー・同じ引数の関数を持つことを型で確かめる。
 * en は NoInfer なので T の推論に使われず、欠けたキーと（オブジェクトのリテラルの検査で）余計なキーが tsc のエラーになる。
 */
export function defineMessages<const T extends Messages>(messages: {
  ja: T;
  en: NoInfer<Widen<T>>;
}): {
  ja: T;
  en: Widen<T>;
} {
  return messages;
}

/** 言語の辞書を選ぶ。server.ts の getMessages と client.tsx の useMessages が使う */
export function pickMessages<M>(messages: { ja: M; en: M }, locale: Locale): M {
  return messages[locale];
}
