import { describe, expect, it } from "vitest";
import {
  buildProvisionalSources,
  findUnsupportedCommitment,
  numberProvisionalCitations,
  validateProvisionalOutput,
} from "./provisional";
import { TOGAMI_JA_EXAMPLE } from "./provisional-examples";
import type { ModelOutput } from "./schema";

const CONTEXT = { targetText: TOGAMI_JA_EXAMPLE.targetText, instruction: TOGAMI_JA_EXAMPLE.instruction };
const REQUEST = "c0mpiled-15: SanFransokyo #3に審査員として参加いただけませんか？";

/** 戸上さんの例で検証を通る出力 */
const VALID: ModelOutput = {
  projectId: null,
  citations: [
    { id: "c1", sourceId: "reply_target", quote: REQUEST },
    { id: "c2", sourceId: "instruction", quote: "ぜひ出たいけど" },
    { id: "c3", sourceId: "instruction", quote: " 日程を確認する " },
  ],
  segments: [
    { text: "戸上様\n\n", citationIds: [] },
    { text: "審査員のご依頼をありがとうございます。", citationIds: ["c1"] },
    { text: "ぜひ参加したいと考えております。", citationIds: ["c2"] },
    { text: "日程を確認のうえ、改めてご連絡いたします。", citationIds: [] },
  ],
  provisional: {
    projectName: "c0mpiled-15 審査員参加",
    projectSummary: "ハッカソンの審査員としての参加",
    known: [
      { text: "c0mpiled-15: SanFransokyo #3 の審査員の依頼", citationIds: ["c1"] },
      { text: "参加の意向がある", citationIds: ["c2"] },
    ],
    pending: ["日程（当日の予定）"],
  },
  inferredContact: null,
};

function withOutput(patch: Partial<ModelOutput>): ModelOutput {
  return { ...VALID, ...patch };
}

function withProvisional(patch: Partial<NonNullable<ModelOutput["provisional"]>>): ModelOutput {
  if (!VALID.provisional) throw new Error("VALID.provisional is null");
  return { ...VALID, provisional: { ...VALID.provisional, ...patch } };
}

describe("buildProvisionalSources", () => {
  it("返信対象と指示（前後の空白を除く）を、決まった id と名前のソースにする", () => {
    expect(buildProvisionalSources("依頼の本文", "  日程を確認する ")).toEqual([
      { id: "reply_target", origin: "reply_target", name: "返信対象", body: "依頼の本文" },
      { id: "instruction", origin: "instruction", name: "返信の指示", body: "日程を確認する" },
    ]);
  });

  it("指示が空（空白だけを含む）なら返信対象だけ", () => {
    expect(buildProvisionalSources("依頼の本文", " \n ").map((source) => source.id)).toEqual(["reply_target"]);
  });
});

describe("validateProvisionalOutput", () => {
  it("返信対象と指示だけを根拠にした出力を通す", () => {
    expect(validateProvisionalOutput(VALID, CONTEXT)).toEqual({ ok: true });
  });

  it("provisional が null なら missing_provisional", () => {
    expect(validateProvisionalOutput(withOutput({ provisional: null }), CONTEXT)).toEqual({
      ok: false,
      reason: "missing_provisional",
    });
  });

  it("projectName が空（空白だけを含む）なら missing_provisional", () => {
    expect(validateProvisionalOutput(withProvisional({ projectName: "  " }), CONTEXT)).toEqual({
      ok: false,
      reason: "missing_provisional",
    });
  });

  it("reply_target・instruction 以外の sourceId（登録済みの資料の ID を含む）は unknown_source", () => {
    for (const sourceId of ["src_contract", "prj_pilot", "", "REPLY_TARGET"]) {
      const output = withOutput({
        citations: [...VALID.citations, { id: "c9", sourceId, quote: "審査員" }],
      });
      expect(validateProvisionalOutput(output, CONTEXT)).toEqual({ ok: false, reason: "unknown_source" });
    }
  });

  it("指示が空のときの instruction は unknown_source", () => {
    const output = withOutput({ citations: [{ id: "c1", sourceId: "instruction", quote: "審査員" }] });
    expect(validateProvisionalOutput(output, { ...CONTEXT, instruction: "  " })).toEqual({
      ok: false,
      reason: "unknown_source",
    });
  });

  it("返信対象・指示の部分文字列でない quote は quote_not_found（前後の空白だけ除いて完全一致）", () => {
    const cases = [
      { sourceId: "reply_target", quote: "審査員として参加いただけませんか?" }, // 全角の ？ を半角に置き換えた
      { sourceId: "reply_target", quote: "日程を確認する" }, // 指示にしかない
      { sourceId: "instruction", quote: "審査員" }, // 返信対象にしかない
      { sourceId: "reply_target", quote: "   " },
    ];
    for (const citation of cases) {
      const output = withOutput({ citations: [...VALID.citations, { id: "c9", ...citation }] });
      expect(validateProvisionalOutput(output, CONTEXT)).toEqual({ ok: false, reason: "quote_not_found" });
    }
  });

  it("citations にない citationIds（返信案・分かっていること）は unknown_citation", () => {
    const inSegment = withOutput({ segments: [...VALID.segments, { text: "以上です。", citationIds: ["c9"] }] });
    expect(validateProvisionalOutput(inSegment, CONTEXT)).toEqual({ ok: false, reason: "unknown_citation" });
    const inKnown = withProvisional({ known: [{ text: "審査員の依頼", citationIds: ["c9"] }] });
    expect(validateProvisionalOutput(inKnown, CONTEXT)).toEqual({ ok: false, reason: "unknown_citation" });
  });

  it("根拠のない「分かっていること」は unsupported_known", () => {
    const output = withProvisional({
      known: [...(VALID.provisional?.known ?? []), { text: "会場は東京", citationIds: [] }],
    });
    expect(validateProvisionalOutput(output, CONTEXT)).toEqual({ ok: false, reason: "unsupported_known" });
  });

  it("日付・金額のパターンを含む文に根拠がなければ unsupported_fact", () => {
    for (const text of ["当日は12月14日の予定です。", "謝礼は10,000円と伺っております。", "See you on December 14."]) {
      const output = withOutput({ segments: [...VALID.segments, { text, citationIds: [] }] });
      expect(validateProvisionalOutput(output, CONTEXT)).toEqual({ ok: false, reason: "unsupported_fact" });
    }
  });

  it("確定の言い方を含む文が指示の引用を根拠に持たなければ unsupported_commitment", () => {
    for (const citationIds of [[], ["c1"]]) {
      const output = withOutput({ segments: [...VALID.segments, { text: "審査員として参加します。", citationIds }] });
      expect(validateProvisionalOutput(output, CONTEXT)).toEqual({ ok: false, reason: "unsupported_commitment" });
    }
  });

  it("指示がはっきり確定を求め、その引用を根拠にした確定の文は通す", () => {
    const context = { ...CONTEXT, instruction: "参加すると伝えて" };
    const output = withOutput({
      citations: [
        { id: "c1", sourceId: "reply_target", quote: REQUEST },
        { id: "c2", sourceId: "instruction", quote: "参加すると伝えて" },
      ],
      segments: [{ text: "審査員として参加します。", citationIds: ["c1", "c2"] }],
      provisional: { ...(VALID.provisional as NonNullable<ModelOutput["provisional"]>), known: [] },
    });
    expect(validateProvisionalOutput(output, context)).toEqual({ ok: true });
  });
});

describe("findUnsupportedCommitment", () => {
  const citations: ModelOutput["citations"] = [
    { id: "r1", sourceId: "reply_target", quote: "参加いただけませんか" },
    { id: "i1", sourceId: "instruction", quote: "参加すると伝えて" },
  ];
  const segment = (text: string, citationIds: string[] = []) => ({ text, citationIds });

  it("日本語の確定の言い方を、根拠がなければ検出する", () => {
    for (const text of [
      "ぜひ参加します。",
      "当日は出席します。",
      "審査員を引き受けます。",
      "喜んでお引き受けします。",
      "日程はこれで確定します。",
    ]) {
      expect(findUnsupportedCommitment([segment(text)], citations)).toEqual(segment(text));
    }
  });

  it("英語の確定の言い方を、根拠がなければ検出する（大文字小文字・曲がったアポストロフィ・全角を問わない）", () => {
    for (const text of [
      "I will attend the event.",
      "I’ll attend the event.",
      "i confirm my participation.",
      "I will join as a judge.",
      "I'll be there.",
      "I accept your invitation.",
      "Ｉ　ｗｉｌｌ　ａｔｔｅｎｄ.", // 全角（NFKC でそろえる）
    ]) {
      expect(findUnsupportedCommitment([segment(text)], citations)).toEqual(segment(text));
    }
  });

  it("返信対象の引用だけを根拠にした確定の文も検出する", () => {
    expect(findUnsupportedCommitment([segment("参加します。", ["r1"])], citations)).toEqual(
      segment("参加します。", ["r1"]),
    );
    expect(findUnsupportedCommitment([segment("I will attend.", ["r1"])], citations)).toEqual(
      segment("I will attend.", ["r1"]),
    );
  });

  it("指示の引用を根拠に持つ確定の文は検出しない", () => {
    expect(findUnsupportedCommitment([segment("参加します。", ["r1", "i1"])], citations)).toBeNull();
    expect(findUnsupportedCommitment([segment("I will attend.", ["i1"])], citations)).toBeNull();
  });

  it("参加の意向（日本語・英語）は検出しない", () => {
    const texts = [
      "ぜひ参加したいです。",
      "ぜひ参加したいと考えております。",
      "日程を確認のうえ、改めてご連絡いたします。",
      "I'd love to join.",
      "I would love to take part.",
      "I would like to attend if the schedule works.",
      "Let me confirm the schedule and get back to you.",
    ];
    expect(
      findUnsupportedCommitment(
        texts.map((text) => segment(text)),
        citations,
      ),
    ).toBeNull();
  });

  it("根拠のない確定の文のうち最初のものを返す", () => {
    const segments = [segment("ありがとうございます。"), segment("出席します。"), segment("参加します。")];
    expect(findUnsupportedCommitment(segments, citations)).toEqual(segment("出席します。"));
  });
});

describe("numberProvisionalCitations", () => {
  it("返信案で初めて使われた順、続けて分かっていることで初めて使われた順に番号を振り、使われない引用を捨てる", () => {
    const output: ModelOutput = {
      ...VALID,
      citations: [
        { id: "c1", sourceId: "reply_target", quote: ` ${REQUEST} ` },
        { id: "c2", sourceId: "instruction", quote: "ぜひ出たいけど" },
        { id: "c3", sourceId: "instruction", quote: "日程を確認する" },
        { id: "c4", sourceId: "reply_target", quote: "ご都合を伺えれば幸いです。" },
        { id: "c5", sourceId: "reply_target", quote: "戸上" },
      ],
      segments: [
        { text: "ぜひ参加したいと考えております。", citationIds: ["c2"] },
        { text: "審査員のご依頼をありがとうございます。", citationIds: ["c1", "c2"] },
        { text: "改めてご連絡いたします。", citationIds: [] },
      ],
      provisional: {
        projectName: "c0mpiled-15 審査員参加",
        projectSummary: "",
        known: [
          { text: "審査員の依頼", citationIds: ["c1"] },
          { text: "都合を聞かれている", citationIds: ["c4", "c1"] },
        ],
        pending: ["日程（当日の予定）"],
      },
    };
    const result = numberProvisionalCitations(output, buildProvisionalSources(CONTEXT.targetText, CONTEXT.instruction));

    expect(result.sources).toEqual([
      {
        ref: 1,
        origin: "instruction",
        sourceId: "instruction",
        kind: null,
        name: "返信の指示",
        quote: "ぜひ出たいけど",
      },
      { ref: 2, origin: "reply_target", sourceId: "reply_target", kind: null, name: "返信対象", quote: REQUEST },
      {
        ref: 3,
        origin: "reply_target",
        sourceId: "reply_target",
        kind: null,
        name: "返信対象",
        quote: "ご都合を伺えれば幸いです。",
      },
    ]);
    expect(result.segments).toEqual([
      { text: "ぜひ参加したいと考えております。", refs: [1] },
      { text: "審査員のご依頼をありがとうございます。", refs: [2, 1] },
      { text: "改めてご連絡いたします。", refs: [] },
    ]);
    expect(result.known).toEqual([
      { text: "審査員の依頼", refs: [2] },
      { text: "都合を聞かれている", refs: [3, 2] },
    ]);
  });

  it("検証していない引用を渡すと例外を投げる", () => {
    const output = withOutput({ segments: [{ text: "x", citationIds: ["c9"] }] });
    expect(() => numberProvisionalCitations(output, buildProvisionalSources("a", "b"))).toThrow(/not validated/);
  });
});
