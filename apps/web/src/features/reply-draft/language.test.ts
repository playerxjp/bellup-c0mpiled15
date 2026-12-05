import { describe, expect, it } from "vitest";
import { detectReplyLanguage } from "./language";

describe("detectReplyLanguage", () => {
  it.each([
    ["ひらがな", "開始日を教えてください。"],
    ["カタカナだけ", "トレーニング"],
    ["漢字だけ", "提供開始日"],
    ["英語の中にかなが 1 文字", "Hello, this is Sato さん"],
  ])("かな・漢字を含む文（%s）は ja", (_label, text) => {
    expect(detectReplyLanguage(text)).toBe("ja");
  });

  it.each([
    ["英語だけ", "From: Emily Carter <emily.carter@company-b.example>\nHi, when will the pilot start?"],
    ["空", ""],
    ["空白だけ", "  \n "],
    ["数字と記号だけ", "12/14 $500"],
  ])("英語だけ・空の文（%s）は en", (_label, text) => {
    expect(detectReplyLanguage(text)).toBe("en");
  });
});
