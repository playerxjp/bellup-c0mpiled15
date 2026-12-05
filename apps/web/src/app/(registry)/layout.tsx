import type { ReactNode } from "react";
import { AppHeader } from "@/components/app-header";

// 登録画面の共通レイアウト（docs/designdoc/registration.md の「画面」）。ヘッダーは共通のナビゲーション（admin-console.md）。
// 認可はここで確かめない。各ページと Server Action が最初に requireRegistryContext を呼ぶ。

export const dynamic = "force-dynamic";

export default function RegistryLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <AppHeader />
      <div className="mx-auto w-full max-w-5xl px-4 py-6">{children}</div>
    </>
  );
}
