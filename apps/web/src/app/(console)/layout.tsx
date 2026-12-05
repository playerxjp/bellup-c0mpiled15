import type { ReactNode } from "react";
import { AppHeader } from "@/components/app-header";

// ダウンロードと管理の画面の共通レイアウト（docs/designdoc/admin-console.md の「ナビゲーション」）。
// 認可はここで確かめない。各ページと Server Action が最初に requireAdminPage・requireMemberPage・requireActiveRole を呼ぶ。

export const dynamic = "force-dynamic";

export default function ConsoleLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <AppHeader />
      <div className="mx-auto w-full max-w-5xl px-4 py-6">{children}</div>
    </>
  );
}
