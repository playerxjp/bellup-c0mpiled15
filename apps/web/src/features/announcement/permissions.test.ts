import { describe, expect, it } from "vitest";
import { canPostAnnouncement } from "./permissions";

describe("canPostAnnouncement", () => {
  it("オーナーは投稿できる", () => {
    expect(canPostAnnouncement("owner")).toBe(true);
  });

  it("オーナー以外は投稿できない", () => {
    expect(canPostAnnouncement("admin")).toBe(false);
    expect(canPostAnnouncement("member")).toBe(false);
    expect(canPostAnnouncement("")).toBe(false);
  });
});
