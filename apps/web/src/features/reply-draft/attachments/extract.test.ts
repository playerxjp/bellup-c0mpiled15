import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { extractFileText, normalizeExtractedText } from "./extract";
import { attachmentInputSchema, FILE_BODY_MAX_LENGTH, FILE_MAX_BYTES } from "./schema";

// 固定ファイルの作り方は __fixtures__/README.md にある

const fixture = (name: string) => new Uint8Array(readFileSync(new URL(`./__fixtures__/${name}`, import.meta.url)));
const extract = (name: string, bytes: Uint8Array = fixture(name)) => extractFileText({ name, bytes });
const utf8 = (text: string) => new TextEncoder().encode(text);

describe("extractFileText の PDF", () => {
  it("3 ページの PDF から本文を取り出し、pageOffsets が各ページの先頭を指す", async () => {
    const bytes = fixture("契約書.pdf");
    const result = await extract("契約書.pdf", bytes);
    if (!result.ok) throw new Error(result.reason);

    expect(result.fileFormat).toBe("pdf");
    expect(result.fileSize).toBe(bytes.byteLength);
    expect(result.pageOffsets).toHaveLength(3);
    const [first, second, third] = result.pageOffsets;
    expect(first).toBe(0);
    expect(result.body.slice(first, second)).toBe(
      "第1条（目的）本契約は、B社チームへの自社SaaSの試験導入（以下「本パイロット」）の条件を定める。\n\n",
    );
    expect(result.body.slice(second, third)).toBe(
      "第2条（期間）本パイロットの期間は、提供開始日から3か月間とする。\n第3条（料金）本パイロットの料金は月額100,000円（税別）とする。\n\n",
    );
    expect(result.body.slice(third)).toBe(
      "第4条（支援）本パイロットには、初回トレーニング1回を含む。追加のトレーニングは別途見積もりとする。",
    );
    // #61 の E2E が使う引用は 3 ページ目にある
    expect(result.body.indexOf("初回トレーニング1回を含む。")).toBeGreaterThan(third);
  });

  it("取り出した結果は Server Action の zod スキーマを通る", async () => {
    const result = await extract("契約書.pdf");
    if (!result.ok) throw new Error(result.reason);
    const { ok: _ok, ...file } = result;
    expect(
      attachmentInputSchema.safeParse({ method: "file", kind: "contract", name: "契約書.pdf", ...file }).success,
    ).toBe(true);
  });

  it("日本語のフォントを埋め込んでいない PDF（Adobe-Japan1 の定義済み CMap）も読み、pageOffsets が各ページの先頭を指す", async () => {
    const result = await extract("cid-japanese.pdf");
    if (!result.ok) throw new Error(result.reason);

    expect(result.pageOffsets).toHaveLength(2);
    const [first, second] = result.pageOffsets;
    expect(first).toBe(0);
    expect(result.body.slice(first, second)).toBe("第1条（目的）本契約は、B社チームへの試験導入の条件を定める。\n\n");
    expect(result.body.slice(second)).toBe(
      "第2条（期間）期間は、提供開始日から3か月間とする。\n第3条（料金）料金は月額100,000円（税別）とする。",
    );
  });

  it("拡張子が大文字でも読む", async () => {
    const result = await extract("契約書.PDF", fixture("契約書.pdf"));
    expect(result.ok && result.fileFormat).toBe("pdf");
  });

  it("文字の層のない PDF は unreadable", async () => {
    expect(await extract("no-text.pdf")).toEqual({ ok: false, reason: "unreadable" });
  });

  it("パスワード付きの PDF は unreadable", async () => {
    expect(await extract("password.pdf")).toEqual({ ok: false, reason: "unreadable" });
  });

  it("壊れた PDF は unreadable", async () => {
    expect(await extract("broken.pdf")).toEqual({ ok: false, reason: "unreadable" });
    expect(await extract("text.pdf", utf8("これは PDF ではありません"))).toEqual({ ok: false, reason: "unreadable" });
  });

  it("読んだ後も渡したバイト列を使える（pdf.js に写しを渡す）", async () => {
    const bytes = fixture("契約書.pdf");
    const length = bytes.byteLength;
    await extract("契約書.pdf", bytes);
    expect(bytes.byteLength).toBe(length);
  });
});

describe("extractFileText の .docx", () => {
  it("段落ごとに本文を取り出す", async () => {
    const result = await extract("提案書.docx");
    expect(result).toEqual({
      ok: true,
      fileFormat: "docx",
      fileSize: fixture("提案書.docx").byteLength,
      body: "提案書・B社全社展開\n\n対象は全部門の約300名。\n\nパイロットの結果を踏まえ、部門ごとに段階的に展開する。",
      pageOffsets: [],
    });
  });

  it("word/document.xml のない zip は unreadable", async () => {
    expect(await extract("broken.docx")).toEqual({ ok: false, reason: "unreadable" });
  });

  it("zip でないファイルは unreadable", async () => {
    expect(await extract("text.docx", utf8("これは docx ではありません"))).toEqual({ ok: false, reason: "unreadable" });
  });
});

describe("extractFileText の .txt・.md", () => {
  const chat = "山本: 12/10は社内検証、12/14にB社へ提供予定。\n鈴木: 了解です。";

  it("UTF-8 の .txt を読み、末尾の改行を除く", async () => {
    const result = await extract("chat.txt");
    expect(result).toEqual({
      ok: true,
      fileFormat: "txt",
      fileSize: fixture("chat.txt").byteLength,
      body: chat,
      pageOffsets: [],
    });
  });

  it("BOM 付きの UTF-8 は BOM を除いて読む", async () => {
    const result = await extract("chat-bom.txt");
    expect(result.ok && result.body).toBe(chat);
  });

  it(".md を読む", async () => {
    const result = await extract("notes.md");
    expect(result.ok && result.fileFormat).toBe("md");
    expect(result.ok && result.body).toBe("# B社パイロット\n\n- 12/14にB社へ提供予定\n- 初回トレーニング1回を含む");
  });

  it("UTF-8 でない .txt（Shift_JIS）は unreadable", async () => {
    expect(await extract("shift_jis.txt")).toEqual({ ok: false, reason: "unreadable" });
  });

  it("空白だけのファイルは unreadable", async () => {
    expect(await extract("empty.txt", utf8(" \r\n\t\n"))).toEqual({ ok: false, reason: "unreadable" });
    expect(await extract("empty.md", new Uint8Array())).toEqual({ ok: false, reason: "unreadable" });
  });

  it("改行を \\n にそろえ、NUL 文字を除く", async () => {
    const result = await extract("crlf.txt", utf8("1行目\r\n2行目\r3行目\u0000\n"));
    expect(result.ok && result.body).toBe("1行目\n2行目\n3行目");
  });
});

describe("extractFileText の本文の長さと大きさ", () => {
  it("本文 50,000 文字は追加できる", async () => {
    const body = "あ".repeat(FILE_BODY_MAX_LENGTH);
    const result = await extract("long.txt", utf8(body));
    expect(result.ok && result.body).toBe(body);
  });

  it("本文 50,001 文字は body_too_long（先頭だけを返さない）", async () => {
    const result = await extract("long.txt", utf8("あ".repeat(FILE_BODY_MAX_LENGTH + 1)));
    expect(result).toEqual({ ok: false, reason: "body_too_long" });
  });

  it("前後の空白は本文の長さに数えない", async () => {
    const result = await extract("long.txt", utf8(`\n\n${"a".repeat(FILE_BODY_MAX_LENGTH)}   \n`));
    expect(result.ok && result.body.length).toBe(FILE_BODY_MAX_LENGTH);
  });

  it("10,000,000 バイトで本文の短い .txt は追加できる", async () => {
    const bytes = new Uint8Array(FILE_MAX_BYTES).fill(0x20);
    bytes.set(utf8("初回トレーニング1回を含む。"));
    const result = await extract("big.txt", bytes);
    expect(result).toEqual({
      ok: true,
      fileFormat: "txt",
      fileSize: 10_000_000,
      body: "初回トレーニング1回を含む。",
      pageOffsets: [],
    });
  });

  it("10,000,001 バイトは読まずに too_large", async () => {
    const bytes = new Uint8Array(FILE_MAX_BYTES + 1).fill(0x20);
    expect(await extract("big.txt", bytes)).toEqual({ ok: false, reason: "too_large" });
    // 形式・大きさの確かめは中身を読まない（壊れた PDF でも too_large）
    expect(await extract("big.pdf", bytes)).toEqual({ ok: false, reason: "too_large" });
  });
});

describe("extractFileText の形式", () => {
  it(".xlsx・.pptx・拡張子なしは中身を読まずに unsupported_format", async () => {
    const bytes = fixture("提案書.docx");
    expect(await extract("見積.xlsx", bytes)).toEqual({ ok: false, reason: "unsupported_format" });
    expect(await extract("提案.pptx", bytes)).toEqual({ ok: false, reason: "unsupported_format" });
    expect(await extract("README", bytes)).toEqual({ ok: false, reason: "unsupported_format" });
  });

  it("形式を大きさより先に確かめる", async () => {
    const bytes = new Uint8Array(FILE_MAX_BYTES + 1);
    expect(await extract("見積.xlsx", bytes)).toEqual({ ok: false, reason: "unsupported_format" });
  });
});

describe("normalizeExtractedText", () => {
  it("ページを \\n\\n でつなぎ、各ページの先頭の位置を返す", () => {
    expect(normalizeExtractedText(["1ページ目", "2ページ目", "3ページ目"])).toEqual({
      body: "1ページ目\n\n2ページ目\n\n3ページ目",
      pageOffsets: [0, 7, 14],
    });
  });

  it("全体の前後の空白を除き、ページの中の空白は残す", () => {
    expect(normalizeExtractedText(["  \n1ページ目 \n", " 2ページ目\n "])).toEqual({
      body: "1ページ目 \n\n\n 2ページ目",
      pageOffsets: [0, 9],
    });
  });

  it("改行を \\n にそろえ、NUL 文字を除く（位置は整えた後で数える）", () => {
    expect(normalizeExtractedText(["a\r\nb\u0000", "c\rd"])).toEqual({ body: "a\nb\n\nc\nd", pageOffsets: [0, 5] });
  });

  it("途中の文字のないページも位置を持つ", () => {
    expect(normalizeExtractedText(["a", "", "c"])).toEqual({ body: "a\n\n\n\nc", pageOffsets: [0, 3, 5] });
  });

  it("先頭の文字のないページは区切りだけを残し、ページ番号をずらさない", () => {
    const { body, pageOffsets } = normalizeExtractedText(["", " \n", "3ページ目"]);
    expect(body).toBe("\n\n\n\n3ページ目");
    expect(pageOffsets).toEqual([0, 2, 4]);
    expect(body.slice(pageOffsets[2])).toBe("3ページ目");
  });

  it("末尾の文字のないページは本文にも位置にも含めない（位置が本文の長さ未満のまま）", () => {
    expect(normalizeExtractedText(["a", "b", " ", ""])).toEqual({ body: "a\n\nb", pageOffsets: [0, 3] });
  });

  it("文字のあるページがなければ空", () => {
    expect(normalizeExtractedText([])).toEqual({ body: "", pageOffsets: [] });
    expect(normalizeExtractedText(["", " \n", "\u0000"])).toEqual({ body: "", pageOffsets: [] });
  });

  it("どのページの並びでも pageOffsets が zod スキーマの条件を満たす", () => {
    const cases = [["a"], ["", "a"], ["a", ""], ["", "a", "", "b", ""], [" a ", "\n", "b\r\n"]];
    for (const pages of cases) {
      const { body, pageOffsets } = normalizeExtractedText(pages);
      const input = {
        method: "file",
        kind: "contract",
        name: "契約書.pdf",
        body,
        fileFormat: "pdf",
        fileSize: 1,
        pageOffsets,
      };
      expect(attachmentInputSchema.safeParse(input).success, JSON.stringify(pages)).toBe(true);
    }
  });
});

describe("add.ts・extract.ts は DB を受け取らない（追加の失敗は記録しない）", () => {
  it("DB・サーバーのモジュールを読み込まない", () => {
    for (const name of ["add.ts", "extract.ts"]) {
      const source = readFileSync(new URL(`./${name}`, import.meta.url), "utf8");
      expect(source, name).not.toMatch(/server\/db|@prisma|prisma|server-only|next\//);
    }
  });
});
