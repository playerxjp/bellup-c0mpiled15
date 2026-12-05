import type { Role } from "@/server/auth/guard";

// 共通のナビゲーションの項目（docs/designdoc/admin-console.md の「ナビゲーション」）。
// 出し分けは表示だけで、権限は各ページと Server Action が確かめる。
// 返信画面（/reply）はデスクトップアプリだけで使うので、項目に入れない（設計メモの「決めたこと」の 17）。

export type NavItem = {
  label: string;
  href: string;
  /** この項目を「いまの画面」とするパス。省略すると `href` だけ */
  activeFor?: readonly string[];
};

// 相手・案件・資料の画面はクライアントの下にたどる画面なので、「クライアント」をいまの画面にする
const CLIENTS: NavItem = {
  label: "クライアント",
  href: "/clients",
  activeFor: ["/clients", "/contacts", "/projects", "/sources"],
};
const DOWNLOAD: NavItem = { label: "ダウンロード", href: "/download" };
const ADMIN: NavItem = { label: "管理", href: "/admin" };

/** 管理のタブ。各ページが requireAdminPage で権限を確かめる */
export const ADMIN_TABS: readonly NavItem[] = [
  { label: "メンバー", href: "/admin/members" },
  { label: "招待", href: "/admin/invitations" },
  { label: "チーム", href: "/admin/settings" },
  { label: "利用状況", href: "/admin/usage" },
];

/** いまの組織での役割に応じたナビゲーションの項目。所属なし（`null`）は「ダウンロード」だけ */
export function navItemsFor(role: Role | null): NavItem[] {
  if (role === null) return [DOWNLOAD];
  if (role === "owner" || role === "admin") return [CLIENTS, DOWNLOAD, ADMIN];
  return [CLIENTS, DOWNLOAD];
}

/** `pathname` が `href` の画面（またはその下の画面）か */
export function isActivePath(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}

/** `pathname` がその項目の画面か */
export function isActiveItem(pathname: string, item: NavItem): boolean {
  return (item.activeFor ?? [item.href]).some((href) => isActivePath(pathname, href));
}
