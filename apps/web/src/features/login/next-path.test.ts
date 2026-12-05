import { describe, expect, it } from "vitest";
import { DEFAULT_NEXT_PATH, resolveNextPath } from "./next-path";

describe("resolveNextPath", () => {
  it("next がなければ /reply", () => {
    expect(resolveNextPath(undefined)).toBe("/reply");
    expect(DEFAULT_NEXT_PATH).toBe("/reply");
  });

  it.each(["/reply", "/", "/reply?x=1#top", "/a/b"])("サイト内のパス %s を受け付ける", (value) => {
    expect(resolveNextPath(value)).toBe(value);
  });

  it.each([
    "",
    "reply",
    "https://evil.example/",
    "//evil.example/",
    "///evil.example/",
    "/\\evil.example/",
    "javascript:alert(1)",
  ])("サイトの外を指しうる %s は /reply にする", (value) => {
    expect(resolveNextPath(value)).toBe("/reply");
  });

  it("同じ名前が複数あるとき（配列）は /reply にする", () => {
    expect(resolveNextPath(["/a", "/b"])).toBe("/reply");
  });
});
