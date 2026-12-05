import { z } from "zod";
import type { UsagePeriodDays } from "./schema";
import type { Db } from "./types";

// 利用状況（docs/designdoc/admin-console.md の「利用状況」「画面」の /admin/usage、「決めたこと」の 12）。
// 数え方は reply-draft.md の成功指標と同じ定義にする。
// - 作成数: 期間内に作られた reply_draft
// - コピー数: そのうち「コピー」ボタン（trigger = 'button'）で 1 回以上コピーされた返信案
// - 手直し: ボタンでコピーした文が generatedText と違う返信案。割合は 手直し ÷ 作成数（0 件は null）
// - 失敗数: 期間内の reply_draft_failure
// コピーは返信案が作られた期間で数える（コピーした日ではない）。SQL は集計だけにし、整形は下の純粋な関数で行う。

const DAY_MS = 24 * 60 * 60 * 1000;
/** 週の区切りと表示に使う時間帯（日本時間）。UTC からのずれ */
const JST_OFFSET_MS = 9 * 60 * 60 * 1000;

/** 数の組。割合は作成数が 0 なら null（画面は「—」） */
export type UsageCounts = {
  created: number;
  copied: number;
  edited: number;
  editedRate: number | null;
  failed: number;
};

/** 週ごとの推移の 1 行。`weekStart` は日本時間の月曜日（YYYY-MM-DD） */
export type UsageWeekRow = UsageCounts & { weekStart: string };

/**
 * メンバー別の 1 行。
 * - `member`: いまのメンバー（0 件の人も）
 * - `former`: 期間内に記録があるが、いまはメンバーではない人（「メンバーではありません」）
 * - `deleted`: ユーザーを消した記録（`userId` が NULL）をまとめた行（「削除したユーザー」）
 */
export type UsageMemberRow = UsageCounts & {
  kind: "member" | "former" | "deleted";
  userId: string | null;
  name: string | null;
  email: string | null;
  role: string | null;
};

export type UsageReport = {
  range: { from: Date; to: Date };
  totals: UsageCounts;
  weekly: UsageWeekRow[];
  members: UsageMemberRow[];
};

/** 返信案の集計の行（ユーザー × 週） */
export type DraftCountRow = { userId: string | null; week: string; created: number; copied: number; edited: number };
/** 失敗の集計の行（ユーザー × 週） */
export type FailureCountRow = { userId: string | null; week: string; failed: number };
/** いまのメンバー */
export type CurrentMember = { userId: string; name: string; email: string; role: string };
/** メンバーではない人の名前とメールアドレス */
export type UserSummary = { id: string; name: string; email: string };

/** `count(*)` は bigint で返るので number にする */
const countSchema = z.union([z.bigint(), z.number()]).transform((value) => Number(value));
const weekSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

const draftCountRowSchema = z.object({
  userId: z.string().nullable(),
  week: weekSchema,
  created: countSchema,
  copied: countSchema,
  edited: countSchema,
});
const failureCountRowSchema = z.object({
  userId: z.string().nullable(),
  week: weekSchema,
  failed: countSchema,
});

/** 期間 `[now - days 日, now)` */
export function usageRange(days: number, now: Date): { from: Date; to: Date } {
  return { from: new Date(now.getTime() - days * DAY_MS), to: new Date(now.getTime()) };
}

/** 手直し ÷ 作成数。作成数 0 は null */
export function editedRate(edited: number, created: number): number | null {
  return created === 0 ? null : edited / created;
}

/** 割合の表示。null は「—」、それ以外は整数の % */
export function formatRate(rate: number | null): string {
  return rate === null ? "—" : `${Math.round(rate * 100)}%`;
}

function emptyCounts(): UsageCounts {
  return { created: 0, copied: 0, edited: 0, editedRate: null, failed: 0 };
}

function addCounts(
  target: UsageCounts,
  source: Partial<Pick<UsageCounts, "created" | "copied" | "edited" | "failed">>,
): void {
  target.created += source.created ?? 0;
  target.copied += source.copied ?? 0;
  target.edited += source.edited ?? 0;
  target.failed += source.failed ?? 0;
}

function withRate<T extends UsageCounts>(counts: T): T {
  return { ...counts, editedRate: editedRate(counts.edited, counts.created) };
}

/** 日時を日本時間の週の始まり（月曜日、YYYY-MM-DD）にする */
export function jstWeekStart(date: Date): string {
  const jst = new Date(date.getTime() + JST_OFFSET_MS);
  const daysSinceMonday = (jst.getUTCDay() + 6) % 7;
  const monday = new Date(Date.UTC(jst.getUTCFullYear(), jst.getUTCMonth(), jst.getUTCDate() - daysSinceMonday));
  return monday.toISOString().slice(0, 10);
}

/** 期間に含まれる週（日本時間の月曜始まり）を古い順に並べる */
export function weeksInRange(range: { from: Date; to: Date }): string[] {
  const last = jstWeekStart(new Date(range.to.getTime() - 1));
  const weeks: string[] = [];
  let week = jstWeekStart(range.from);
  while (week <= last) {
    weeks.push(week);
    const next = new Date(`${week}T00:00:00Z`);
    next.setUTCDate(next.getUTCDate() + 7);
    week = next.toISOString().slice(0, 10);
  }
  return weeks;
}

/** 週ごとの推移。期間のすべての週を出す（0 件の週も） */
export function buildWeeklyRows(
  range: { from: Date; to: Date },
  drafts: readonly DraftCountRow[],
  failures: readonly FailureCountRow[],
): UsageWeekRow[] {
  const byWeek = new Map<string, UsageWeekRow>();
  for (const weekStart of weeksInRange(range)) byWeek.set(weekStart, { weekStart, ...emptyCounts() });
  const rowFor = (weekStart: string) => {
    let row = byWeek.get(weekStart);
    if (!row) {
      // 境界のずれで期間の外の週が来ても、数を落とさない
      row = { weekStart, ...emptyCounts() };
      byWeek.set(weekStart, row);
    }
    return row;
  };
  for (const draft of drafts) addCounts(rowFor(draft.week), draft);
  for (const failure of failures) addCounts(rowFor(failure.week), failure);
  return [...byWeek.values()].sort((a, b) => a.weekStart.localeCompare(b.weekStart)).map(withRate);
}

const ROLE_ORDER: Record<string, number> = { owner: 0, admin: 1, member: 2 };
const KIND_ORDER: Record<UsageMemberRow["kind"], number> = { member: 0, former: 1, deleted: 2 };

/**
 * メンバー別の内訳。いまのメンバー全員（0 件も）、記録があるがメンバーではない人、
 * `userId` が NULL の記録をまとめた「削除したユーザー」の順。メンバーの中は役割（owner・admin・member）、名前の順。
 * 記録はすべてどれかの行に入るので、行の合計は全体の合計と一致する。
 */
export function buildMemberRows(
  members: readonly CurrentMember[],
  drafts: readonly DraftCountRow[],
  failures: readonly FailureCountRow[],
  formerUsers: readonly UserSummary[],
): UsageMemberRow[] {
  const rows = new Map<string | null, UsageMemberRow>();
  for (const member of members) {
    rows.set(member.userId, {
      kind: "member",
      userId: member.userId,
      name: member.name,
      email: member.email,
      role: member.role,
      ...emptyCounts(),
    });
  }
  const users = new Map(formerUsers.map((user) => [user.id, user]));
  const rowFor = (userId: string | null) => {
    let row = rows.get(userId);
    if (!row) {
      const user = userId === null ? undefined : users.get(userId);
      row = {
        kind: userId === null ? "deleted" : "former",
        userId,
        name: user?.name ?? null,
        email: user?.email ?? null,
        role: null,
        ...emptyCounts(),
      };
      rows.set(userId, row);
    }
    return row;
  };
  for (const draft of drafts) addCounts(rowFor(draft.userId), draft);
  for (const failure of failures) addCounts(rowFor(failure.userId), failure);

  return [...rows.values()]
    .sort(
      (a, b) =>
        KIND_ORDER[a.kind] - KIND_ORDER[b.kind] ||
        (ROLE_ORDER[a.role ?? ""] ?? 9) - (ROLE_ORDER[b.role ?? ""] ?? 9) ||
        (a.name ?? "").localeCompare(b.name ?? "", "ja") ||
        (a.email ?? "").localeCompare(b.email ?? "") ||
        (a.userId ?? "").localeCompare(b.userId ?? ""),
    )
    .map(withRate);
}

/** 行の合計。メンバー別の合計と全体の合計を同じ計算にする */
export function sumCounts(rows: readonly UsageCounts[]): UsageCounts {
  const total = emptyCounts();
  for (const row of rows) addCounts(total, row);
  return withRate(total);
}

/** 集計の行から利用状況を組み立てる（SQL と分けた純粋な関数） */
export function buildUsageReport(input: {
  range: { from: Date; to: Date };
  drafts: readonly DraftCountRow[];
  failures: readonly FailureCountRow[];
  members: readonly CurrentMember[];
  formerUsers: readonly UserSummary[];
}): UsageReport {
  const members = buildMemberRows(input.members, input.drafts, input.failures, input.formerUsers);
  return {
    range: input.range,
    totals: sumCounts(members),
    weekly: buildWeeklyRows(input.range, input.drafts, input.failures),
    members,
  };
}

/** 返信案をユーザー × 週（日本時間の月曜始まり）で数える */
async function queryDraftCounts(
  db: Db,
  organizationId: string,
  range: { from: Date; to: Date },
): Promise<DraftCountRow[]> {
  const rows = await db.$queryRaw<unknown[]>`
    SELECT d."userId" AS "userId",
           to_char(date_trunc('week', (d."createdAt" AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Tokyo'), 'YYYY-MM-DD') AS week,
           count(*) AS created,
           count(*) FILTER (WHERE EXISTS (
             SELECT 1 FROM reply_draft_copy c
             WHERE c."replyDraftId" = d.id AND c.trigger = 'button'
           )) AS copied,
           count(*) FILTER (WHERE EXISTS (
             SELECT 1 FROM reply_draft_copy c
             WHERE c."replyDraftId" = d.id AND c.trigger = 'button' AND c.text <> d."generatedText"
           )) AS edited
    FROM reply_draft d
    WHERE d."organizationId" = ${organizationId}
      AND d."createdAt" >= ${range.from}
      AND d."createdAt" < ${range.to}
    GROUP BY 1, 2
  `;
  return z.array(draftCountRowSchema).parse(rows);
}

/** 生成の失敗をユーザー × 週で数える */
async function queryFailureCounts(
  db: Db,
  organizationId: string,
  range: { from: Date; to: Date },
): Promise<FailureCountRow[]> {
  const rows = await db.$queryRaw<unknown[]>`
    SELECT f."userId" AS "userId",
           to_char(date_trunc('week', (f."createdAt" AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Tokyo'), 'YYYY-MM-DD') AS week,
           count(*) AS failed
    FROM reply_draft_failure f
    WHERE f."organizationId" = ${organizationId}
      AND f."createdAt" >= ${range.from}
      AND f."createdAt" < ${range.to}
    GROUP BY 1, 2
  `;
  return z.array(failureCountRowSchema).parse(rows);
}

/** 利用状況を読む。期間は `[now - days 日, now)` */
export async function loadUsageReport(
  db: Db,
  input: { organizationId: string; days: UsagePeriodDays; now: Date },
): Promise<UsageReport> {
  const range = usageRange(input.days, input.now);
  const [drafts, failures, memberRecords] = await Promise.all([
    queryDraftCounts(db, input.organizationId, range),
    queryFailureCounts(db, input.organizationId, range),
    db.member.findMany({
      where: { organizationId: input.organizationId },
      select: { userId: true, role: true, user: { select: { name: true, email: true } } },
    }),
  ]);
  const members: CurrentMember[] = memberRecords.map((member) => ({
    userId: member.userId,
    role: member.role,
    name: member.user.name,
    email: member.user.email,
  }));

  const memberIds = new Set(members.map((member) => member.userId));
  const formerIds = [
    ...new Set(
      [...drafts, ...failures].flatMap((row) =>
        row.userId !== null && !memberIds.has(row.userId) ? [row.userId] : [],
      ),
    ),
  ];
  const formerUsers =
    formerIds.length === 0
      ? []
      : await db.user.findMany({ where: { id: { in: formerIds } }, select: { id: true, name: true, email: true } });

  return buildUsageReport({ range, drafts, failures, members, formerUsers });
}

/** 利用状況のページを開いた記録を 1 行足す（成功指標「週 1 回以上見る」のため） */
export async function recordUsageReportView(
  db: Db,
  input: { organizationId: string; userId: string; days: UsagePeriodDays },
): Promise<void> {
  await db.usageReportView.create({
    data: { organizationId: input.organizationId, userId: input.userId, days: input.days },
  });
}

/**
 * 利用状況のページを開いたときの処理。見た記録を 1 行足し、利用状況を読む。
 * ページは権限を確かめた（`requireAdminPage`）あとにこれを呼ぶ。
 */
export async function openUsageReport(
  db: Db,
  input: { organizationId: string; userId: string; days: UsagePeriodDays; now: Date },
): Promise<UsageReport> {
  const [report] = await Promise.all([
    loadUsageReport(db, { organizationId: input.organizationId, days: input.days, now: input.now }),
    recordUsageReportView(db, { organizationId: input.organizationId, userId: input.userId, days: input.days }),
  ]);
  return report;
}
