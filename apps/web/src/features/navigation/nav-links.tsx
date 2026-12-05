"use client";

import { cn } from "cn";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { isActiveItem, type NavItem } from "./items";

// ナビゲーションとタブのリンク。いまの画面のリンクに aria-current="page" を付けて強調する。
// いまのパスはクライアントでしか読めないので、ここだけクライアントコンポーネントにする。

export function NavLinks({ items, variant }: { items: readonly NavItem[]; variant: "header" | "tabs" }) {
  const pathname = usePathname();

  return items.map((item) => {
    const active = isActiveItem(pathname, item);
    return (
      <Link
        key={item.href}
        href={item.href}
        aria-current={active ? "page" : undefined}
        className={cn(
          "transition-colors hover:text-foreground",
          active ? "font-medium text-foreground" : "text-muted-foreground",
          variant === "tabs" && "-mb-px border-b-2 px-1 pb-2",
          variant === "tabs" && (active ? "border-primary" : "border-transparent"),
        )}
      >
        {item.label}
      </Link>
    );
  });
}
