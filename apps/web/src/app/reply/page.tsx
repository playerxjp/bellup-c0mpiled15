import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { SiteHeader } from "@/components/site-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { resolveActiveOrganizationId } from "@/features/reply-draft/organization";
import { auth } from "@/server/auth";
import { prisma } from "@/server/db";
import { LogoutButton } from "../login/logout-button";
import { ReplyScreen } from "./reply-screen";

// 返信画面（docs/designdoc/reply-draft.md の「画面」）。デスクトップアプリが開く。Web のトップからはリンクしない。

export const metadata = { title: "返信案 | bellup" };
/** Server Action（actions.ts）の上限。AI の 30 秒に DB の読み書きを足しても収まるように */
export const maxDuration = 60;

export default async function ReplyPage() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect("/login?next=/reply");

  // 本番以外の画面にはシードのデータしかない前提で、架空のデータであることを示す
  const showDemoNotice = process.env.VERCEL_ENV !== "production";
  const organizationId = await resolveActiveOrganizationId(prisma, session);

  return (
    <>
      <SiteHeader email={session.user.email} actions={<LogoutButton />} />
      {organizationId ? (
        <ReplyScreen />
      ) : (
        <main className="mx-auto w-full max-w-3xl px-4 py-6">
          <Card>
            <CardHeader>
              <CardTitle>
                <h1 className="text-xl">返信案</h1>
              </CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-sm text-muted-foreground">組織に所属していません</p>
            </CardContent>
          </Card>
        </main>
      )}
      {showDemoNotice && (
        <footer className="mx-auto w-full max-w-3xl px-4 pb-6 text-xs text-muted-foreground">
          Fictional demo data
        </footer>
      )}
    </>
  );
}
