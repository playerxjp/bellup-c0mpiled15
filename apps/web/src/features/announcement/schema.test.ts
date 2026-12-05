import { describe, expect, it } from "vitest";
import { ANNOUNCEMENT_MAX_LENGTH, countAnnouncementLength, parseAnnouncementBody } from "./schema";

describe("parseAnnouncementBody", () => {
  it("1 文字は投稿できる", () => {
    expect(parseAnnouncementBody("a")).toEqual({ ok: true, body: "a" });
  });

  it("140 文字ちょうどは投稿できる", () => {
    const body = "あ".repeat(ANNOUNCEMENT_MAX_LENGTH);
    expect(parseAnnouncementBody(body)).toEqual({ ok: true, body });
  });

  it("141 文字は too_long", () => {
    expect(parseAnnouncementBody("あ".repeat(141))).toEqual({ ok: false, reason: "too_long" });
  });

  it("空文字は empty", () => {
    expect(parseAnnouncementBody("")).toEqual({ ok: false, reason: "empty" });
  });

  it("空白・改行だけ（全角空白を含む）は empty", () => {
    expect(parseAnnouncementBody(" 　\r\n\t ")).toEqual({ ok: false, reason: "empty" });
  });

  it("文字列以外は empty", () => {
    expect(parseAnnouncementBody(null)).toEqual({ ok: false, reason: "empty" });
  });

  it("前後の空白を取り除いて保存し、取り除いた後の文字数で判定する", () => {
    const body = "あ".repeat(ANNOUNCEMENT_MAX_LENGTH);
    expect(parseAnnouncementBody(`  ${body}\n`)).toEqual({ ok: true, body });
  });

  it("絵文字は 1 文字と数える（140 個は投稿でき、141 個はできない）", () => {
    expect(parseAnnouncementBody("🔔".repeat(140))).toEqual({ ok: true, body: "🔔".repeat(140) });
    expect(parseAnnouncementBody("🔔".repeat(141))).toEqual({ ok: false, reason: "too_long" });
  });

  it("改行（\\r\\n）は \\n にそろえて 1 文字と数える", () => {
    const lines = `${"あ".repeat(69)}\r\n${"い".repeat(70)}`;
    expect(parseAnnouncementBody(lines)).toEqual({ ok: true, body: `${"あ".repeat(69)}\n${"い".repeat(70)}` });
  });
});

describe("countAnnouncementLength", () => {
  it("コードポイントで数える", () => {
    expect(countAnnouncementLength("a🔔あ")).toBe(3);
  });
});
