import { describe, expect, it, vi } from "vitest";
import { usagePeriodSchema } from "./schema";
import type { Db } from "./types";
import {
  buildMemberRows,
  buildUsageReport,
  buildWeeklyRows,
  type CurrentMember,
  type DraftCountRow,
  editedRate,
  type FailureCountRow,
  formatRate,
  jstWeekStart,
  loadUsageReport,
  openUsageReport,
  recordUsageReportView,
  sumCounts,
  usageRange,
  weeksInRange,
} from "./usage";

const NOW = new Date("2026-12-05T03:00:00Z"); // 日本時間 12/5（土）12:00

const OWNER: CurrentMember = {
  userId: "u-owner",
  name: "サンプル オーナー",
  email: "owner@example.com",
  role: "owner",
};
const MEMBER: CurrentMember = {
  userId: "u-member",
  name: "サンプル メンバー",
  email: "member@example.com",
  role: "member",
};
const ADMIN: CurrentMember = { userId: "u-admin", name: "サンプル 管理者", email: "admin@example.com", role: "admin" };

describe("editedRate・formatRate", () => {
  it("作成数 0 件は null で、画面は「—」", () => {
    expect(editedRate(0, 0)).toBeNull();
    expect(formatRate(editedRate(0, 0))).toBe("—");
  });

  it("手直し 1 件 / 作成 4 件で 25%", () => {
    expect(editedRate(1, 4)).toBe(0.25);
    expect(formatRate(editedRate(1, 4))).toBe("25%");
  });

  it("手直し 0 件は 0%、端数は四捨五入", () => {
    expect(formatRate(editedRate(0, 3))).toBe("0%");
    expect(formatRate(editedRate(1, 3))).toBe("33%");
    expect(formatRate(editedRate(2, 3))).toBe("67%");
  });
});

describe("usageRange", () => {
  it("[now - days 日, now)", () => {
    expect(usageRange(7, NOW)).toEqual({ from: new Date("2026-11-28T03:00:00Z"), to: NOW });
    expect(usageRange(30, NOW).from).toEqual(new Date("2026-11-05T03:00:00Z"));
    expect(usageRange(90, NOW).from).toEqual(new Date("2026-09-06T03:00:00Z"));
  });
});

describe("期間の指定（usagePeriodSchema）", () => {
  it.each([
    ["7", 7],
    ["30", 30],
    ["90", 90],
    [undefined, 30],
    ["14", 30],
    ["abc", 30],
    [["90", "7"], 90],
  ])("days=%j は %d 日", (days, expected) => {
    expect(usagePeriodSchema.parse({ days }).days).toBe(expected);
  });
});

describe("jstWeekStart・weeksInRange", () => {
  it("日本時間の月曜 0 時で区切る", () => {
    // 日本時間 11/30（月）0:30
    expect(jstWeekStart(new Date("2026-11-29T15:30:00Z"))).toBe("2026-11-30");
    // 日本時間 11/29（日）23:30
    expect(jstWeekStart(new Date("2026-11-29T14:30:00Z"))).toBe("2026-11-23");
  });

  it("期間に含まれる週を古い順に並べる", () => {
    expect(weeksInRange(usageRange(7, NOW))).toEqual(["2026-11-23", "2026-11-30"]);
    expect(weeksInRange(usageRange(30, NOW))).toHaveLength(5);
  });
});

describe("buildWeeklyRows", () => {
  it("0 件の週も出し、返信案と失敗を週ごとに足す", () => {
    const drafts: DraftCountRow[] = [
      { userId: OWNER.userId, week: "2026-11-30", created: 3, copied: 2, edited: 1 },
      { userId: null, week: "2026-11-30", created: 1, copied: 1, edited: 0 },
    ];
    const failures: FailureCountRow[] = [{ userId: OWNER.userId, week: "2026-11-23", failed: 2 }];
    expect(buildWeeklyRows(usageRange(7, NOW), drafts, failures)).toEqual([
      { weekStart: "2026-11-23", created: 0, copied: 0, edited: 0, editedRate: null, failed: 2 },
      { weekStart: "2026-11-30", created: 4, copied: 3, edited: 1, editedRate: 0.25, failed: 0 },
    ]);
  });
});

describe("buildMemberRows", () => {
  it("いまのメンバー全員（0 件も）を役割・名前の順に出す", () => {
    const rows = buildMemberRows([MEMBER, ADMIN, OWNER], [], [], []);
    expect(rows.map((row) => [row.kind, row.userId, row.created, row.editedRate])).toEqual([
      ["member", OWNER.userId, 0, null],
      ["member", ADMIN.userId, 0, null],
      ["member", MEMBER.userId, 0, null],
    ]);
  });

  it("メンバーではない人の記録は「former」、userId が NULL の記録は 1 行の「deleted」にまとめ、合計と一致する", () => {
    const drafts: DraftCountRow[] = [
      { userId: OWNER.userId, week: "2026-11-23", created: 2, copied: 1, edited: 1 },
      { userId: OWNER.userId, week: "2026-11-30", created: 2, copied: 1, edited: 0 },
      { userId: "u-left", week: "2026-11-30", created: 3, copied: 2, edited: 2 },
      { userId: null, week: "2026-11-23", created: 1, copied: 1, edited: 1 },
      { userId: null, week: "2026-11-30", created: 1, copied: 0, edited: 0 },
    ];
    const failures: FailureCountRow[] = [
      { userId: null, week: "2026-11-30", failed: 1 },
      { userId: "u-left", week: "2026-11-23", failed: 1 },
      { userId: MEMBER.userId, week: "2026-11-30", failed: 2 },
    ];
    const rows = buildMemberRows([MEMBER, OWNER], drafts, failures, [
      { id: "u-left", name: "辞めた 人", email: "left@example.com" },
    ]);

    expect(rows).toEqual([
      {
        kind: "member",
        userId: OWNER.userId,
        name: OWNER.name,
        email: OWNER.email,
        role: "owner",
        created: 4,
        copied: 2,
        edited: 1,
        editedRate: 0.25,
        failed: 0,
      },
      {
        kind: "member",
        userId: MEMBER.userId,
        name: MEMBER.name,
        email: MEMBER.email,
        role: "member",
        created: 0,
        copied: 0,
        edited: 0,
        editedRate: null,
        failed: 2,
      },
      {
        kind: "former",
        userId: "u-left",
        name: "辞めた 人",
        email: "left@example.com",
        role: null,
        created: 3,
        copied: 2,
        edited: 2,
        editedRate: 2 / 3,
        failed: 1,
      },
      {
        kind: "deleted",
        userId: null,
        name: null,
        email: null,
        role: null,
        created: 2,
        copied: 1,
        edited: 1,
        editedRate: 0.5,
        failed: 1,
      },
    ]);

    const report = buildUsageReport({
      range: usageRange(30, NOW),
      drafts,
      failures,
      members: [MEMBER, OWNER],
      formerUsers: [{ id: "u-left", name: "辞めた 人", email: "left@example.com" }],
    });
    expect(report.totals).toEqual({ created: 9, copied: 5, edited: 4, editedRate: 4 / 9, failed: 4 });
    expect(sumCounts(report.members)).toEqual(report.totals);
    expect(sumCounts(report.weekly)).toEqual(report.totals);
  });

  it("名前を読めなかったメンバーではない人も、行は残す", () => {
    const rows = buildMemberRows([], [{ userId: "u-x", week: "2026-11-30", created: 1, copied: 0, edited: 0 }], [], []);
    expect(rows).toEqual([
      {
        kind: "former",
        userId: "u-x",
        name: null,
        email: null,
        role: null,
        created: 1,
        copied: 0,
        edited: 0,
        editedRate: 0,
        failed: 0,
      },
    ]);
  });
});

describe("buildUsageReport", () => {
  it("記録が 0 件なら数はすべて 0、割合は null", () => {
    const report = buildUsageReport({
      range: usageRange(7, NOW),
      drafts: [],
      failures: [],
      members: [OWNER],
      formerUsers: [],
    });
    expect(report.totals).toEqual({ created: 0, copied: 0, edited: 0, editedRate: null, failed: 0 });
    expect(report.weekly.every((week) => week.created === 0 && week.editedRate === null)).toBe(true);
    expect(report.members).toHaveLength(1);
  });
});

function fakeDb(options: { drafts: unknown[]; failures: unknown[]; members: unknown[]; users?: unknown[] }) {
  const queryRaw = vi.fn(async (strings: TemplateStringsArray) =>
    strings.join("?").includes("reply_draft_failure") ? options.failures : options.drafts,
  );
  const db = {
    $queryRaw: queryRaw,
    member: { findMany: vi.fn(async () => options.members) },
    user: { findMany: vi.fn(async () => options.users ?? []) },
    usageReportView: { create: vi.fn(async () => ({})) },
  };
  return { db, asDb: db as unknown as Db };
}

describe("loadUsageReport", () => {
  it("SQL の値はすべてパラメーターで渡し、bigint を number にして組み立てる", async () => {
    const { db, asDb } = fakeDb({
      drafts: [
        { userId: OWNER.userId, week: "2026-11-30", created: 4n, copied: 2n, edited: 1n },
        { userId: "u-left", week: "2026-11-30", created: 1n, copied: 0n, edited: 0n },
      ],
      failures: [{ userId: null, week: "2026-11-23", failed: 1n }],
      members: [{ userId: OWNER.userId, role: "owner", user: { name: OWNER.name, email: OWNER.email } }],
      users: [{ id: "u-left", name: "辞めた 人", email: "left@example.com" }],
    });

    const report = await loadUsageReport(asDb, { organizationId: "org-1", days: 7, now: NOW });

    expect(db.$queryRaw).toHaveBeenCalledTimes(2);
    for (const [strings, ...values] of db.$queryRaw.mock.calls as unknown as [TemplateStringsArray, ...unknown[]][]) {
      expect(strings.join("")).not.toContain("org-1");
      expect(values).toEqual(["org-1", new Date("2026-11-28T03:00:00Z"), NOW]);
    }
    expect(db.member.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { organizationId: "org-1" } }));
    expect(db.user.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { id: { in: ["u-left"] } } }));

    expect(report.range).toEqual({ from: new Date("2026-11-28T03:00:00Z"), to: NOW });
    expect(report.totals).toEqual({ created: 5, copied: 2, edited: 1, editedRate: 0.2, failed: 1 });
    expect(report.members.map((row) => [row.kind, row.created, row.failed])).toEqual([
      ["member", 4, 0],
      ["former", 1, 0],
      ["deleted", 0, 1],
    ]);
  });

  it("メンバーではない人がいなければ user を読まない", async () => {
    const { db, asDb } = fakeDb({ drafts: [], failures: [], members: [] });
    await loadUsageReport(asDb, { organizationId: "org-1", days: 30, now: NOW });
    expect(db.user.findMany).not.toHaveBeenCalled();
  });

  it("想定外の行の形は zod で拒否する", async () => {
    const { asDb } = fakeDb({ drafts: [{ userId: 1, week: "x", created: "a" }], failures: [], members: [] });
    await expect(loadUsageReport(asDb, { organizationId: "org-1", days: 30, now: NOW })).rejects.toThrow();
  });
});

describe("recordUsageReportView", () => {
  it("usage_report_view に 1 行足す", async () => {
    const { db, asDb } = fakeDb({ drafts: [], failures: [], members: [] });
    await recordUsageReportView(asDb, { organizationId: "org-1", userId: "u-owner", days: 90 });
    expect(db.usageReportView.create).toHaveBeenCalledTimes(1);
    expect(db.usageReportView.create).toHaveBeenCalledWith({
      data: { organizationId: "org-1", userId: "u-owner", days: 90 },
    });
  });
});

describe("openUsageReport", () => {
  it.each([7, 30, 90] as const)("開くたびに usage_report_view に 1 行記録し、%d 日の利用状況を返す", async (days) => {
    const { db, asDb } = fakeDb({ drafts: [], failures: [], members: [] });

    const report = await openUsageReport(asDb, { organizationId: "org-1", userId: "u-owner", days, now: NOW });
    expect(db.usageReportView.create).toHaveBeenCalledTimes(1);
    expect(db.usageReportView.create).toHaveBeenCalledWith({
      data: { organizationId: "org-1", userId: "u-owner", days },
    });
    expect(report.range).toEqual(usageRange(days, NOW));

    await openUsageReport(asDb, { organizationId: "org-1", userId: "u-owner", days, now: NOW });
    expect(db.usageReportView.create).toHaveBeenCalledTimes(2);
  });
});
