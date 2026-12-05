import { describe, expect, it } from "vitest";
import { formatAnnouncementDate } from "./list";

describe("formatAnnouncementDate", () => {
  it("日本時間で表示する", () => {
    expect(formatAnnouncementDate(new Date("2026-12-05T00:05:00Z"))).toBe("2026/12/5 09:05");
  });

  it("UTC で前日の夜は日本時間の翌日になる", () => {
    expect(formatAnnouncementDate(new Date("2026-12-04T15:30:00Z"))).toBe("2026/12/5 00:30");
  });
});
