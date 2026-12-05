"use client";

import { createContext, type ReactNode, useContext } from "react";
import { DEFAULT_LOCALE, type Locale, pickMessages } from "./messages";

// Client Component 用（docs/designdoc/demo-english.md の「辞書」）。
// 言語は root layout が Cookie から決めて LocaleProvider で渡す。画面の JavaScript は Cookie を読まない。
// 辞書は各画面の messages.ts を直接 import して useMessages に渡す（差し込む値を受け取る関数は props で渡せないため）。

const LocaleContext = createContext<Locale>(DEFAULT_LOCALE);

export function LocaleProvider({ locale, children }: { locale: Locale; children: ReactNode }) {
  return <LocaleContext value={locale}>{children}</LocaleContext>;
}

export function useLocale(): Locale {
  return useContext(LocaleContext);
}

export function useMessages<M>(messages: { ja: M; en: M }): M {
  return pickMessages(messages, useLocale());
}
