import Link from "next/link";
import { formatOrganizationSummary } from "@/features/organization/summary";
import { prisma } from "@/server/db";

export const dynamic = "force-dynamic";

// チームの一覧は開発用 DB のサンプルデータを確かめるためのもの（bootstrap 1.8）。
// staging・production（VERCEL_ENV=production）では表示しない。
const showSampleData = process.env.VERCEL_ENV !== "production";

export default async function HomePage() {
  if (!showSampleData) {
    return (
      <main>
        <h1>bellup</h1>
      </main>
    );
  }

  const organizations = await prisma.organization.findMany({
    orderBy: { createdAt: "asc" },
    include: { _count: { select: { members: true } } },
  });

  return (
    <main>
      <h1>bellup</h1>
      <h2>チーム</h2>
      {organizations.length === 0 ? (
        <p>チームがありません。`pnpm setup:dev` でサンプルデータを投入してください。</p>
      ) : (
        <ul>
          {organizations.map((org) => (
            <li key={org.id}>
              <Link href={`/teams/${org.slug}`}>
                {formatOrganizationSummary({ name: org.name, memberCount: org._count.members })}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
