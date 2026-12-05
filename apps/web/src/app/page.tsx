import { headers } from "next/headers";
import Link from "next/link";
import { AppHeader } from "@/components/app-header";
import { SiteHeader } from "@/components/site-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { formatOrganizationSummary } from "@/features/organization/summary";
import { auth } from "@/server/auth";
import { ADMIN_ROLES, loadActiveMembership } from "@/server/auth/context";
import { prisma } from "@/server/db";

export const dynamic = "force-dynamic";

// チームの一覧は開発用 DB のサンプルデータを確かめるためのもの（bootstrap 1.8）。
// staging・production（VERCEL_ENV=production）では表示しない。
const showSampleData = process.env.VERCEL_ENV !== "production";

// トップ（docs/designdoc/admin-console.md の「画面」の `/`）。
// ログインしていればダッシュボード（各画面の入口）、していなければいまのトップに「ログイン」を足したもの。
export default async function HomePage() {
  const session = await auth.api.getSession({ headers: await headers() });
  return session ? <Dashboard /> : <SignedOutHome />;
}

async function Dashboard() {
  const membership = await loadActiveMembership();
  const organization = membership
    ? await prisma.organization.findUnique({ where: { id: membership.organizationId }, select: { name: true } })
    : null;

  return (
    <>
      <AppHeader />
      <main className="mx-auto grid w-full max-w-5xl gap-6 px-4 py-6">
        <h1 className="text-2xl font-semibold tracking-tight">{organization?.name ?? "bellup"}</h1>
        {membership ? (
          // 返信画面（/reply）へのリンクは置かない。返信案はデスクトップアプリだけで作る（設計メモの「決めたこと」の 17）
          <ul aria-label="入口" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <EntryCard
              title="デスクトップアプリ"
              description="返信案はデスクトップアプリで作ります。⌘⇧B で開きます。"
              href="/download"
              action="デスクトップアプリをダウンロード"
            />
            <EntryCard
              title="クライアント"
              description="クライアント・相手・案件・資料を登録します。返信案はこの登録をもとに作ります。"
              href="/clients"
              action="クライアントを開く"
            />
            {ADMIN_ROLES.includes(membership.role) && (
              <EntryCard
                title="管理"
                description="メンバーの招待と役割、チーム名、利用状況を見ます。"
                href="/admin"
                action="管理を開く"
              />
            )}
          </ul>
        ) : (
          <Card>
            <CardHeader>
              <CardTitle>
                <h2>組織に所属していません</h2>
              </CardTitle>
              <CardDescription>
                <p>管理者に招待を頼んでください。デスクトップアプリはダウンロードできます。</p>
              </CardDescription>
            </CardHeader>
            <CardFooter>
              <Button asChild variant="outline">
                <Link href="/download">ダウンロード</Link>
              </Button>
            </CardFooter>
          </Card>
        )}
      </main>
    </>
  );
}

function EntryCard({
  title,
  description,
  href,
  action,
}: {
  title: string;
  description: string;
  href: string;
  action: string;
}) {
  return (
    <li className="grid">
      <Card>
        <CardHeader>
          <CardTitle>
            <h2>{title}</h2>
          </CardTitle>
          <CardDescription>
            <p>{description}</p>
          </CardDescription>
        </CardHeader>
        <CardFooter className="mt-auto">
          <Button asChild variant="outline">
            <Link href={href}>{action}</Link>
          </Button>
        </CardFooter>
      </Card>
    </li>
  );
}

async function SignedOutHome() {
  const organizations = showSampleData
    ? await prisma.organization.findMany({
        orderBy: { createdAt: "asc" },
        include: { _count: { select: { members: true } } },
      })
    : null;

  return (
    <>
      <SiteHeader />
      <main className="mx-auto grid w-full max-w-3xl gap-6 px-4 py-10">
        <h1 className="text-2xl font-semibold tracking-tight">bellup</h1>
        <div>
          <Button asChild>
            <Link href="/login?next=/">ログイン</Link>
          </Button>
        </div>
        {organizations && (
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
        )}
      </main>
    </>
  );
}
