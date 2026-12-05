import type { ReactNode } from "react";
import { ADMIN_TABS } from "@/features/navigation/items";
import { NavLinks } from "@/features/navigation/nav-links";

// 管理の画面のタブ（docs/designdoc/admin-console.md の「決めたこと」の 7）。
// 権限はここで確かめない（レイアウトは Server Action を守らず、ページの描画と並んで動く）。各ページが最初に requireAdminPage を呼ぶ。
// member が開いたときはページが notFound() を呼ぶので、このタブも 404 の画面に置き換わる。

export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <div className="grid gap-6">
      <nav aria-label="管理" className="flex flex-wrap gap-x-6 gap-y-2 border-b text-sm">
        <NavLinks items={ADMIN_TABS} variant="tabs" />
      </nav>
      {children}
    </div>
  );
}
