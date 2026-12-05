import { describe, expect, it } from "vitest";
import { numberCitations, validateModelOutput } from "../citations";
import type { ModelOutput } from "../schema";
import type { CandidateProject, NumberedSource } from "../types";
import { markAttachmentSources, pageOfQuote, toAttachmentSources, withAttachmentSources } from "./sources";
import type { AttachmentInput } from "./types";

const pasted: AttachmentInput = {
  method: "paste",
  kind: "internal_chat",
  name: "貼り付けた会話 1",
  body: "山本: 12/10は社内検証、12/14にB社へ提供予定。",
  pageOffsets: [],
};

/** 3 ページの PDF。ページは "\n\n" でつなぐ */
const pdfPages = ["第1条 目的", "第2条 期間", "第3条 支援 初回トレーニング1回を含む。"];
const pdfBody = pdfPages.join("\n\n");
const pdfOffsets = [0, pdfPages[0].length + 2, pdfPages[0].length + 2 + pdfPages[1].length + 2];

const pdf: AttachmentInput = {
  method: "file",
  kind: "contract",
  name: "契約書.pdf",
  body: pdfBody,
  fileFormat: "pdf",
  fileSize: 12_345,
  pageOffsets: pdfOffsets,
};

const docx: AttachmentInput = {
  method: "file",
  kind: "proposal",
  name: "提案書.docx",
  body: "全社展開の提案。初回トレーニング1回を含む。",
  fileFormat: "docx",
  fileSize: 2_000,
  pageOffsets: [],
};

const pilot: CandidateProject = {
  id: "project-pilot",
  name: "B社・パイロット導入",
  summary: "B社チームへの自社SaaSの試験導入",
  sources: [
    {
      id: "source-contract",
      kind: "contract",
      name: "締結済み契約書・B社パイロット",
      body: "第4条（支援）本パイロットには、初回トレーニング1回を含む。",
    },
  ],
};

const rollout: CandidateProject = {
  id: "project-rollout",
  name: "B社・全社展開の検討",
  summary: "B社全社への自社SaaSの展開の検討",
  sources: [{ id: "source-proposal", kind: "proposal", name: "提案書・B社全社展開", body: "B社全社への展開案。" }],
};

describe("toAttachmentSources", () => {
  it("追加した順に attachment:1〜attachment:5 を振り、種類・名前・本文をそのまま持つ", () => {
    const attachments = [pasted, pdf, docx, { ...pasted, name: "貼り付けた会話 2" }, { ...docx, name: "5 件目" }];

    const sources = toAttachmentSources(attachments);

    expect(sources.map((source) => source.id)).toEqual([
      "attachment:1",
      "attachment:2",
      "attachment:3",
      "attachment:4",
      "attachment:5",
    ]);
    expect(sources[0]).toEqual({
      id: "attachment:1",
      kind: "internal_chat",
      name: "貼り付けた会話 1",
      body: pasted.body,
    });
    expect(sources[1]).toEqual({ id: "attachment:2", kind: "contract", name: "契約書.pdf", body: pdfBody });
  });

  it("資料がなければ空", () => {
    expect(toAttachmentSources([])).toEqual([]);
  });
});

describe("withAttachmentSources", () => {
  it("候補の各案件の sources の後ろに追加した資料を並べ、元の案件は変えない", () => {
    const attachmentSources = toAttachmentSources([pasted, pdf]);

    const projects = withAttachmentSources([pilot, rollout], attachmentSources);

    expect(projects.map((project) => project.sources.map((source) => source.id))).toEqual([
      ["source-contract", "attachment:1", "attachment:2"],
      ["source-proposal", "attachment:1", "attachment:2"],
    ]);
    expect(pilot.sources).toHaveLength(1);
  });

  const output = (citations: ModelOutput["citations"]): ModelOutput => ({
    projectId: pilot.id,
    citations,
    segments: [
      { text: "12月14日にご提供予定です。", citationIds: ["c1"] },
      { text: "初回トレーニング1回を含みます。", citationIds: ["c2"] },
    ],
    provisional: null,
    inferredContact: null,
  });

  it("並べると、追加した資料の本文の引用は validateModelOutput を通り、numberCitations で番号が付く", () => {
    const projects = withAttachmentSources([pilot], toAttachmentSources([pasted]));
    const valid = output([
      { id: "c1", sourceId: "attachment:1", quote: "12/14にB社へ提供予定" },
      { id: "c2", sourceId: "source-contract", quote: "初回トレーニング1回を含む。" },
    ]);

    const validation = validateModelOutput(valid, projects);

    expect(validation.ok).toBe(true);
    if (!validation.ok) return;
    expect(numberCitations(valid, validation.project.sources).sources).toEqual([
      {
        ref: 1,
        origin: "source",
        sourceId: "attachment:1",
        kind: "internal_chat",
        name: "貼り付けた会話 1",
        quote: "12/14にB社へ提供予定",
      },
      {
        ref: 2,
        origin: "source",
        sourceId: "source-contract",
        kind: "contract",
        name: "締結済み契約書・B社パイロット",
        quote: "初回トレーニング1回を含む。",
      },
    ]);
  });

  it("追加した資料の本文にない引用は quote_not_found で拒否される", () => {
    const projects = withAttachmentSources([pilot], toAttachmentSources([pasted]));
    const invalid = output([
      { id: "c1", sourceId: "attachment:1", quote: "12/21にB社へ提供予定" },
      { id: "c2", sourceId: "source-contract", quote: "初回トレーニング1回を含む。" },
    ]);

    expect(validateModelOutput(invalid, projects)).toEqual({ ok: false, reason: "quote_not_found" });
  });

  it("並べないと、追加した資料の引用は unknown_source で拒否される", () => {
    const cited = output([
      { id: "c1", sourceId: "attachment:1", quote: "12/14にB社へ提供予定" },
      { id: "c2", sourceId: "source-contract", quote: "初回トレーニング1回を含む。" },
    ]);

    expect(validateModelOutput(cited, [pilot])).toEqual({ ok: false, reason: "unknown_source" });
  });
});

describe("pageOfQuote", () => {
  const pageStart = (page: number) => pdfOffsets[page - 1];
  const pageEnd = (page: number) => pageStart(page) + pdfPages[page - 1].length - 1;

  it("各ページの先頭の文字から始まる引用は、そのページ", () => {
    for (const page of [1, 2, 3]) {
      const quote = pdfBody.slice(pageStart(page), pageStart(page) + 3);
      expect(pdfBody.indexOf(quote)).toBe(pageStart(page));
      expect(pageOfQuote(pdfBody, pdfOffsets, quote)).toBe(page);
    }
  });

  it("各ページの最後の文字から始まる引用は、そのページ", () => {
    // 最後の文字は 1 文字だけでは他の位置にも現れるので、ページの区切りをまたいで次のページの先頭まで引用する
    for (const page of [1, 2]) {
      const quote = pdfBody.slice(pageEnd(page), pageStart(page + 1) + 2);
      expect(pdfBody.indexOf(quote)).toBe(pageEnd(page));
      expect(pageOfQuote(pdfBody, pdfOffsets, quote)).toBe(page);
    }
    const lastQuote = pdfBody.slice(pageEnd(3));
    expect(lastQuote).toBe("。");
    expect(pdfBody.indexOf(lastQuote)).toBe(pageEnd(3));
    expect(pageOfQuote(pdfBody, pdfOffsets, lastQuote)).toBe(3);
  });

  it("3 ページ目の「初回トレーニング1回を含む。」は 3", () => {
    expect(pageOfQuote(pdfBody, pdfOffsets, "初回トレーニング1回を含む。")).toBe(3);
  });

  it("同じ文が複数あれば最初の位置のページ", () => {
    const body = "見積\n\n見積";
    expect(pageOfQuote(body, [0, 4], "見積")).toBe(1);
  });

  it("前後の空白を除いて探す", () => {
    expect(pageOfQuote(pdfBody, pdfOffsets, "  第2条 期間\n")).toBe(2);
  });

  it("本文にない引用・空の引用は null", () => {
    expect(pageOfQuote(pdfBody, pdfOffsets, "第9条")).toBeNull();
    expect(pageOfQuote(pdfBody, pdfOffsets, "  ")).toBeNull();
  });

  it("ページの区切りがない（pdf 以外）は null", () => {
    expect(pageOfQuote(docx.body, [], "初回トレーニング1回を含む。")).toBeNull();
  });
});

describe("markAttachmentSources", () => {
  const registered: NumberedSource = {
    ref: 1,
    origin: "source",
    sourceId: "source-contract",
    kind: "contract",
    name: "締結済み契約書・B社パイロット",
    quote: "初回トレーニング1回を含む。",
  };
  const fromAttachment = (ref: number, sourceId: string, name: string, quote: string): NumberedSource => ({
    ref,
    origin: "source",
    sourceId,
    kind: "contract",
    name,
    quote,
  });

  it("追加した資料からの引用にだけ attachment を付け、PDF ならページ番号、それ以外は null", () => {
    const numbered = [
      registered,
      fromAttachment(2, "attachment:1", "貼り付けた会話 1", "12/14にB社へ提供予定"),
      fromAttachment(3, "attachment:2", "契約書.pdf", "初回トレーニング1回を含む。"),
      fromAttachment(4, "attachment:3", "提案書.docx", "全社展開の提案。"),
    ];

    expect(markAttachmentSources(numbered, [pasted, pdf, docx])).toEqual([
      registered,
      { ...numbered[1], attachment: { position: 1, page: null } },
      { ...numbered[2], attachment: { position: 2, page: 3 } },
      { ...numbered[3], attachment: { position: 3, page: null } },
    ]);
  });

  it("返信対象・指示の引用と、追加した資料にない番号には付けない", () => {
    const numbered: NumberedSource[] = [
      { ref: 1, origin: "reply_target", sourceId: "reply_target", kind: null, name: "返信対象", quote: "開始日" },
      fromAttachment(2, "attachment:4", "ない資料", "文"),
      fromAttachment(3, "attachment:0", "ない資料", "文"),
    ];

    expect(markAttachmentSources(numbered, [pasted])).toEqual(numbered);
  });

  it("資料がなければ何も変えない", () => {
    expect(markAttachmentSources([registered], [])).toEqual([registered]);
  });
});
