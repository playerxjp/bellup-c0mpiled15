import { headers } from "next/headers";
import Link from "next/link";
import { SiteHeader } from "@/components/site-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatOrganizationSummary } from "@/features/organization/summary";
import { auth } from "@/server/auth";
import { prisma } from "@/server/db";
import { LogoutButton } from "./login/logout-button";

export const dynamic = "force-dynamic";

// チームの一覧は開発用 DB のサンプルデータを確かめるためのもの（bootstrap 1.8）。
// staging・production（VERCEL_ENV=production）では表示しない。
const showSampleData = process.env.VERCEL_ENV !== "production";

export default async function HomePage() {
  const session = await auth.api.getSession({ headers: await headers() });
  const header = <SiteHeader email={session?.user.email} actions={<LogoutButton />} />;
  // 登録の画面（docs/designdoc/registration.md）。未ログインで開くとログインに移る
  const registryLink = (
    <nav aria-label="登録">
      <Button asChild variant="outline">
        <Link href="/clients">クライアント</Link>
      </Button>
    </nav>
  );

  if (!showSampleData) {
    return (
      <>
        {header}
        <main className="mx-auto grid w-full max-w-3xl gap-6 px-4 py-10">
          <h1 className="text-2xl font-semibold tracking-tight">bellup</h1>
          {registryLink}
        </main>
      </>
    );
  }

  const organizations = await prisma.organization.findMany({
    orderBy: { createdAt: "asc" },
    include: { _count: { select: { members: true } } },
  });

  return (
    <>
      {header}
      <main className="mx-auto grid w-full max-w-3xl gap-6 px-4 py-10">
        <h1 className="text-2xl font-semibold tracking-tight">bellup</h1>
        {registryLink}
        <Card>
          <CardHeader>
            <CardTitle>
              <h2>チーム</h2>
            </CardTitle>
          </CardHeader>
          <CardContent>
            {organizations.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                チームがありません。`pnpm setup:dev` でサンプルデータを投入してください。
              </p>
            ) : (
              <ul className="divide-y rounded-md border">
                {organizations.map((org) => (
                  <li key={org.id} className="px-4 py-3 text-sm">
                    {formatOrganizationSummary({ name: org.name, memberCount: org._count.members })}
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </main>
    </>
  );
}
