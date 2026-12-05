import { headers } from "next/headers";
import { LogoutButton } from "@/app/login/logout-button";
import { AppName, SiteHeader } from "@/components/site-header";
import { Badge } from "@/components/ui/badge";
import { navItemsFor } from "@/features/navigation/items";
import { NavLinks } from "@/features/navigation/nav-links";
import { auth } from "@/server/auth";
import { loadActiveMembership } from "@/server/auth/context";

// ログイン後の画面に置く共通のヘッダー（docs/designdoc/admin-console.md の「ナビゲーション」）。
// いまの組織の役割を読み、owner・admin にだけ「管理」を出す。出し分けは表示だけで、権限は各ページと Server Action が確かめる。
// /reply・/login・/invite/<id> には置かない（/reply はデスクトップアプリの窓で、別のページに移ると次のショートカットで返信画面が出ない）。

// staging・production（VERCEL_ENV=production）では表示しない
const showDemoNotice = process.env.VERCEL_ENV !== "production";

export async function AppHeader() {
  const session = await auth.api.getSession({ headers: await headers() });
  // 未ログインのときは各ページがログインに移すので、アプリ名だけを出す
  const membership = session ? await loadActiveMembership() : null;
  const items = session ? navItemsFor(membership?.role ?? null) : [];

  return (
    <SiteHeader
      email={session?.user.email}
      actions={<LogoutButton />}
      nav={
        // 「登録」は登録の画面の E2E（registration-*.spec.ts）が使う名前
        <nav aria-label="登録" className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
          <AppName />
          <NavLinks items={items} variant="header" />
        </nav>
      }
    >
      {showDemoNotice && (
        <Badge variant="outline" role="note">
          Fictional demo data
        </Badge>
      )}
    </SiteHeader>
  );
}
