import type { Metadata } from "next";
import type { ReactNode } from "react";
import { LocaleProvider } from "@/i18n/client";
import { getLocale } from "@/i18n/server";
import "./globals.css";

export const metadata: Metadata = {
  title: "bellup",
};

// 共通のヘッダーはページ・レイアウトごとに置く（ログイン中の利用者を出すかどうかが画面で違うため。docs/designdoc/ui-foundation.md）
// 言語は Cookie bellup_lang で決め、<html lang> と Client Component の辞書（LocaleProvider）に渡す（docs/designdoc/demo-english.md）。
// cookies() を読むので全ページが動的な描画になる（設計メモの決めたこと 6）。
export default async function RootLayout({ children }: { children: ReactNode }) {
  const locale = await getLocale();
  return (
    <html lang={locale}>
      <body className="min-h-svh bg-background font-sans text-foreground antialiased">
        <LocaleProvider locale={locale}>{children}</LocaleProvider>
      </body>
    </html>
  );
}
