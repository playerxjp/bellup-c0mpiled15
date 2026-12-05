import { describe, expect, it } from "vitest";
import { checkCanAdd, checkFileSize, checkPastedText, detectFileFormat, nextPasteName } from "./add";
import { ATTACHMENT_MESSAGES } from "./schema";

describe("checkCanAdd", () => {
  it("追加済みが 4 件までなら追加できる（5 件目は追加できる）", () => {
    expect(checkCanAdd(0)).toBeNull();
    expect(checkCanAdd(4)).toBeNull();
  });

  it("追加済みが 5 件なら「追加できるのは 5 件までです」（6 件目は追加できない）", () => {
    expect(checkCanAdd(5)).toBe("追加できるのは 5 件までです");
    expect(checkCanAdd(6)).toBe(ATTACHMENT_MESSAGES.tooMany);
  });
});

describe("checkPastedText", () => {
  it("0 文字と空白だけは「貼り付けた会話が空です」", () => {
    expect(checkPastedText("")).toBe("貼り付けた会話が空です");
    expect(checkPastedText(" \n\t　\r\n")).toBe("貼り付けた会話が空です");
  });

  it("1 文字と 20,000 文字は追加できる", () => {
    expect(checkPastedText("a")).toBeNull();
    expect(checkPastedText("あ".repeat(20_000))).toBeNull();
  });

  it("20,001 文字は「貼り付けた会話が長すぎます（20,000 文字まで）」", () => {
    expect(checkPastedText("あ".repeat(20_001))).toBe("貼り付けた会話が長すぎます（20,000 文字まで）");
  });

  it("前後の空白は数えない（送るときも除く）", () => {
    expect(checkPastedText(`  ${"a".repeat(20_000)}\n\n`)).toBeNull();
    expect(checkPastedText(`  ${"a".repeat(20_001)}\n\n`)).toBe(ATTACHMENT_MESSAGES.pasteTooLong);
  });
});

describe("nextPasteName", () => {
  it("貼り付けを追加した回数に 1 を足した番号を付ける", () => {
    expect(nextPasteName(0)).toBe("貼り付けた会話 1");
    expect(nextPasteName(1)).toBe("貼り付けた会話 2");
    expect(nextPasteName(4)).toBe("貼り付けた会話 5");
  });
});

describe("detectFileFormat", () => {
  it(".pdf・.docx・.txt・.md を受け付ける", () => {
    expect(detectFileFormat("契約書.pdf")).toBe("pdf");
    expect(detectFileFormat("提案書.docx")).toBe("docx");
    expect(detectFileFormat("chat.txt")).toBe("txt");
    expect(detectFileFormat("notes.md")).toBe("md");
  });

  it("大文字・小文字を区別しない", () => {
    expect(detectFileFormat("契約書.PDF")).toBe("pdf");
    expect(detectFileFormat("提案書.Docx")).toBe("docx");
    expect(detectFileFormat("CHAT.TXT")).toBe("txt");
    expect(detectFileFormat("NOTES.MD")).toBe("md");
  });

  it("最後の拡張子で決める", () => {
    expect(detectFileFormat("契約書.v2.final.pdf")).toBe("pdf");
    expect(detectFileFormat("契約書.pdf.xlsx")).toBeNull();
  });

  it(".xlsx・.pptx・.doc・拡張子なしは対応していない（理由は「対応していない形式です…」）", () => {
    expect(detectFileFormat("見積.xlsx")).toBeNull();
    expect(detectFileFormat("提案.pptx")).toBeNull();
    expect(detectFileFormat("古い契約書.doc")).toBeNull();
    expect(detectFileFormat("README")).toBeNull();
    expect(detectFileFormat("契約書.")).toBeNull();
    expect(ATTACHMENT_MESSAGES.unsupportedFormat).toBe(
      "対応していない形式です（.docx・.pdf・.txt・.md を選んでください）",
    );
  });

  it("Object のプロパティ名を形式にしない", () => {
    expect(detectFileFormat("a.constructor")).toBeNull();
    expect(detectFileFormat("a.__proto__")).toBeNull();
  });
});

describe("checkFileSize", () => {
  it("10,000,000 バイトまでは追加できる", () => {
    expect(checkFileSize(0)).toBeNull();
    expect(checkFileSize(10_000_000)).toBeNull();
  });

  it("10,000,001 バイトは「ファイルが大きすぎます（10 MB まで）」", () => {
    expect(checkFileSize(10_000_001)).toBe("ファイルが大きすぎます（10 MB まで）");
  });
});
