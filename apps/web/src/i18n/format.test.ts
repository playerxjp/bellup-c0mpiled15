import { describe, expect, it } from "vitest";
import { formatDateTime, formatNumber } from "./format";

describe("formatDateTime", () => {
  // 2026-12-05 09:30（日本時間）
  const date = new Date("2026-12-05T00:30:00Z");

  it("ja はいまの登録画面（record-stamp.tsx）と同じ書式", () => {
    expect(formatDateTime("ja", date)).toBe(
      new Intl.DateTimeFormat("ja-JP", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Tokyo" }).format(
        date,
      ),
    );
    expect(formatDateTime("ja", date)).toContain("2026/12/05");
  });

  it("en は英語の月名で、日本時間で出す", () => {
    expect(formatDateTime("en", date)).toMatch(/^Dec 5, 2026,? 9:30\s?AM$/);
  });
});

describe("formatNumber", () => {
  it("3 桁ごとに区切る", () => {
    expect(formatNumber("ja", 100000)).toBe("100,000");
    expect(formatNumber("en", 1234.5)).toBe("1,234.5");
  });
});
