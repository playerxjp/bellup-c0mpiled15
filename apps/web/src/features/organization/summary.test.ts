import { describe, expect, it } from "vitest";
import { formatOrganizationSummary } from "./summary";

describe("formatOrganizationSummary", () => {
  it("メンバー数を表示する", () => {
    expect(formatOrganizationSummary({ name: "サンプルチーム", memberCount: 3 })).toBe(
      "サンプルチーム（メンバー 3 人）",
    );
  });

  it("メンバーがいないチームはメンバーなしと表示する", () => {
    expect(formatOrganizationSummary({ name: "空のチーム", memberCount: 0 })).toBe("空のチーム（メンバーなし）");
  });
});
