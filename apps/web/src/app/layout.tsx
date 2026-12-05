import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "bellup",
};

// 共通のヘッダーはページ・レイアウトごとに置く（ログイン中の利用者を出すかどうかが画面で違うため。docs/designdoc/ui-foundation.md）
export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ja">
      <body className="min-h-svh bg-background font-sans text-foreground antialiased">{children}</body>
    </html>
  );
}
