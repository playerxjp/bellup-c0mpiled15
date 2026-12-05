import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { USAGE_PERIOD_DAYS, usagePeriodSchema } from "@/features/admin/schema";
import { formatRate, openUsageReport, type UsageCounts, type UsageMemberRow } from "@/features/admin/usage";
import { requireAdminPage } from "@/server/auth/context";
import { prisma } from "@/server/db";

// 利用状況（docs/designdoc/admin-console.md の「画面」の /admin/usage、owner・admin だけ）。
// 期間は ?days=7・30・90（既定 30、不正な値も 30）。開くたびに usage_report_view に 1 行記録する。

export const dynamic = "force-dynamic";

export const metadata = { title: "利用状況 | bellup" };

const PATHNAME = "/admin/usage";

const dateTimeFormat = new Intl.DateTimeFormat("ja-JP", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Tokyo",
});

/** 週の始まり（YYYY-MM-DD、日本時間の月曜日）を「2026/11/30（月）の週」にする */
function weekLabel(weekStart: string): string {
  return `${weekStart.replaceAll("-", "/")}（月）の週`;
}

const TOTAL_ITEMS: { key: string; label: string; value: (counts: UsageCounts) => string }[] = [
  { key: "created", label: "作成数", value: (counts) => String(counts.created) },
  { key: "copied", label: "コピー数", value: (counts) => String(counts.copied) },
  { key: "edited", label: "手直ししてコピーした数", value: (counts) => String(counts.edited) },
  { key: "edited-rate", label: "手直ししてコピーした割合", value: (counts) => formatRate(counts.editedRate) },
  { key: "failed", label: "生成の失敗数", value: (counts) => String(counts.failed) },
];

function CountCells({ counts }: { counts: UsageCounts }) {
  return (
    <>
      <TableCell className="text-right tabular-nums">{counts.created}</TableCell>
      <TableCell className="text-right tabular-nums">{counts.copied}</TableCell>
      <TableCell className="text-right tabular-nums">{counts.edited}</TableCell>
      <TableCell className="text-right tabular-nums">{formatRate(counts.editedRate)}</TableCell>
      <TableCell className="text-right tabular-nums">{counts.failed}</TableCell>
    </>
  );
}

function CountHeads() {
  return (
    <>
      <TableHead className="text-right">作成数</TableHead>
      <TableHead className="text-right">コピー数</TableHead>
      <TableHead className="text-right">手直し</TableHead>
      <TableHead className="text-right">割合</TableHead>
      <TableHead className="text-right">失敗数</TableHead>
    </>
  );
}

function MemberName({ row }: { row: UsageMemberRow }) {
  if (row.kind === "deleted") return <span className="text-muted-foreground">削除したユーザー</span>;
  return (
    <div className="grid gap-0.5">
      <span className="flex items-center gap-2 font-medium">
        {row.name ?? "（名前なし）"}
        {row.kind === "former" && <Badge variant="outline">メンバーではありません</Badge>}
      </span>
      {row.email && <span className="text-xs text-muted-foreground">{row.email}</span>}
    </div>
  );
}

export default async function UsagePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const membership = await requireAdminPage(PATHNAME);
  const { days } = usagePeriodSchema.parse({ days: (await searchParams).days });

  const report = await openUsageReport(prisma, {
    organizationId: membership.organizationId,
    userId: membership.userId,
    days,
    now: new Date(),
  });

  return (
    <main className="mx-auto grid w-full max-w-5xl gap-6 px-4 py-6">
      <div className="grid gap-2">
        <h1 className="text-2xl font-semibold tracking-tight">利用状況</h1>
        <p className="text-sm text-muted-foreground" data-testid="usage-range">
          {dateTimeFormat.format(report.range.from)} 〜 {dateTimeFormat.format(report.range.to)}（日本時間）
        </p>
      </div>

      <nav aria-label="期間" className="flex flex-wrap gap-2">
        {USAGE_PERIOD_DAYS.map((option) => (
          <Button key={option} asChild size="sm" variant={option === days ? "default" : "outline"}>
            <Link href={`${PATHNAME}?days=${option}`} aria-current={option === days ? "page" : undefined}>
              直近 {option} 日
            </Link>
          </Button>
        ))}
      </nav>

      <section aria-labelledby="usage-totals-heading" className="grid gap-3">
        <h2 id="usage-totals-heading" className="text-lg font-semibold">
          合計
        </h2>
        <ul aria-label="合計" className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {TOTAL_ITEMS.map((item) => (
            <li key={item.key}>
              <Card className="h-full gap-2 py-4">
                <CardHeader className="px-4">
                  <CardTitle className="text-sm font-normal text-muted-foreground">{item.label}</CardTitle>
                </CardHeader>
                <CardContent className="px-4">
                  <p className="text-2xl font-semibold tabular-nums" data-testid={`usage-total-${item.key}`}>
                    {item.value(report.totals)}
                  </p>
                </CardContent>
              </Card>
            </li>
          ))}
        </ul>
        <p className="text-xs text-muted-foreground">
          コピー数は「コピー」ボタンでコピーした返信案の数（生成直後の自動コピーは数えない）。手直しは、コピーした文が生成した文と違うもの。割合は作成数に対する手直しの割合。コピーは返信案を作った期間で数える。
        </p>
      </section>

      <section aria-labelledby="usage-weekly-heading" className="grid gap-3">
        <h2 id="usage-weekly-heading" className="text-lg font-semibold">
          週ごとの推移
        </h2>
        <Card className="py-0">
          <CardContent className="px-2">
            <Table aria-labelledby="usage-weekly-heading">
              <TableHeader>
                <TableRow>
                  <TableHead>週（月曜始まり）</TableHead>
                  <CountHeads />
                </TableRow>
              </TableHeader>
              <TableBody>
                {report.weekly.map((week) => (
                  <TableRow key={week.weekStart}>
                    <TableCell>{weekLabel(week.weekStart)}</TableCell>
                    <CountCells counts={week} />
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </section>

      <section aria-labelledby="usage-members-heading" className="grid gap-3">
        <h2 id="usage-members-heading" className="text-lg font-semibold">
          メンバー別
        </h2>
        <Card className="py-0">
          <CardContent className="px-2">
            <Table aria-labelledby="usage-members-heading">
              <TableHeader>
                <TableRow>
                  <TableHead>名前</TableHead>
                  <TableHead>役割</TableHead>
                  <CountHeads />
                </TableRow>
              </TableHeader>
              <TableBody>
                {report.members.map((row) => (
                  <TableRow key={row.userId ?? "deleted"} data-testid="usage-member-row">
                    <TableCell>
                      <MemberName row={row} />
                    </TableCell>
                    <TableCell>{row.role ?? "—"}</TableCell>
                    <CountCells counts={row} />
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </section>
    </main>
  );
}
