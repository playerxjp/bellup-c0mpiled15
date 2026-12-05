import { headers } from "next/headers";
import Link from "next/link";
import type { ReactNode } from "react";
import { auth } from "@/server/auth";

// 登録画面の共通レイアウト（docs/designdoc/registration.md の「画面」）。
// 認可はここで確かめない。各ページと Server Action が最初に requireRegistryContext を呼ぶ。

export const dynamic = "force-dynamic";

// staging・production（VERCEL_ENV=production）では表示しない
const showDemoNotice = process.env.VERCEL_ENV !== "production";

export default async function RegistryLayout({ children }: { children: ReactNode }) {
  const session = await auth.api.getSession({ headers: await headers() });

  return (
    <>
      <header style={{ borderBottom: "1px solid #ddd", marginBottom: "1.5rem", paddingBottom: "0.75rem" }}>
        <nav aria-label="登録" style={{ alignItems: "center", display: "flex", flexWrap: "wrap", gap: "1rem" }}>
          <Link href="/">bellup</Link>
          <Link href="/clients">クライアント</Link>
          {session && (
            <span style={{ marginLeft: "auto" }}>
              ログイン中のメールアドレス: <strong>{session.user.email}</strong>
            </span>
          )}
        </nav>
        {showDemoNotice && (
          <p role="note" style={{ color: "#8a5a00", margin: "0.5rem 0 0" }}>
            Fictional demo data
          </p>
        )}
      </header>
      {children}
    </>
  );
}
