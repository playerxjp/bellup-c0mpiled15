import { headers } from "next/headers";
import Link from "next/link";
import type { ReactNode } from "react";
import { AppName, SiteHeader } from "@/components/site-header";
import { Badge } from "@/components/ui/badge";
import { auth } from "@/server/auth";
import { LogoutButton } from "../login/logout-button";

// 登録画面の共通レイアウト（docs/designdoc/registration.md の「画面」）。
// 認可はここで確かめない。各ページと Server Action が最初に requireRegistryContext を呼ぶ。

export const dynamic = "force-dynamic";

// staging・production（VERCEL_ENV=production）では表示しない
const showDemoNotice = process.env.VERCEL_ENV !== "production";

export default async function RegistryLayout({ children }: { children: ReactNode }) {
  const session = await auth.api.getSession({ headers: await headers() });

  return (
    <>
      <SiteHeader
        email={session?.user.email}
        actions={<LogoutButton />}
        nav={
          <nav aria-label="登録" className="flex items-center gap-4 text-sm">
            <AppName />
            <Link href="/clients" className="text-muted-foreground transition-colors hover:text-foreground">
              クライアント
            </Link>
          </nav>
        }
      >
        {showDemoNotice && (
          <Badge variant="outline" role="note">
            Fictional demo data
          </Badge>
        )}
      </SiteHeader>
      <div className="mx-auto w-full max-w-5xl px-4 py-6">{children}</div>
    </>
  );
}
