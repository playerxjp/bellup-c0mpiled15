import { describe, expect, it } from "vitest";
import { shouldLoadClipboard } from "./clipboard";

describe("shouldLoadClipboard", () => {
  it("クリップボードの文が空なら、返信対象を変えない", () => {
    expect(shouldLoadClipboard({ clipboard: "", currentTarget: "前の返信対象", lastCopied: null })).toBe(false);
  });

  it("空白だけの文も空として扱う", () => {
    expect(shouldLoadClipboard({ clipboard: " \n\t　", currentTarget: "", lastCopied: null })).toBe(false);
  });

  it("bellup が最後にコピーした返信案と同じなら、返信対象を変えない", () => {
    expect(
      shouldLoadClipboard({
        clipboard: "12月14日にご提供します。",
        currentTarget: "元のメール",
        lastCopied: "12月14日にご提供します。",
      }),
    ).toBe(false);
  });

  it("いまの返信対象と同じなら、何もしない", () => {
    expect(shouldLoadClipboard({ clipboard: "元のメール", currentTarget: "元のメール", lastCopied: null })).toBe(false);
  });

  it("それ以外は、返信対象をその文に置き換える", () => {
    expect(shouldLoadClipboard({ clipboard: "新しいメール", currentTarget: "元のメール", lastCopied: "返信案" })).toBe(
      true,
    );
    expect(shouldLoadClipboard({ clipboard: "新しいメール", currentTarget: "", lastCopied: null })).toBe(true);
  });

  it("最後にコピーした返信案と少しでも違えば置き換える", () => {
    expect(
      shouldLoadClipboard({ clipboard: "返信案。追記", currentTarget: "元のメール", lastCopied: "返信案。" }),
    ).toBe(true);
  });
});
