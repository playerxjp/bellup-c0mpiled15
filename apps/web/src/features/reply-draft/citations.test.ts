import { describe, expect, it } from "vitest";
import { containsDateOrAmount, numberCitations, toPlainText, validateModelOutput } from "./citations";
import type { ModelOutput } from "./schema";
import type { CandidateProject } from "./types";

const CHAT = {
  id: "src_chat",
  kind: "internal_chat" as const,
  name: "社内Slack・B社パイロット",
  body: "山本: B社パイロットの環境準備、順調です。\n山本: 12/10は社内検証、12/14にB社へ提供予定。",
};
const CONTRACT = {
  id: "src_contract",
  kind: "contract" as const,
  name: "締結済み契約書・B社パイロット",
  body: "第3条（料金）月額100,000円（税別）とする。\n第4条（支援）本パイロットには、初回トレーニング1回を含む。",
};
const PROPOSAL = {
  id: "src_proposal",
  kind: "proposal" as const,
  name: "提案書・B社全社展開",
  body: "B社全社への展開案。対象は全部門の約300名。",
};

const PILOT: CandidateProject = {
  id: "prj_pilot",
  name: "B社・パイロット導入",
  summary: "",
  sources: [CHAT, CONTRACT],
};
const ROLLOUT: CandidateProject = { id: "prj_rollout", name: "B社・全社展開の検討", summary: "", sources: [PROPOSAL] };

function validOutput(): ModelOutput {
  return {
    projectId: "prj_pilot",
    citations: [
      { id: "c1", sourceId: "src_chat", quote: "12/14にB社へ提供予定" },
      { id: "c2", sourceId: "src_contract", quote: "  初回トレーニング1回を含む。\n" },
    ],
    segments: [
      { text: "佐藤様\n\n", citationIds: [] },
      { text: "提供開始日は12月14日です。", citationIds: ["c1"] },
      { text: "初回トレーニング1回が含まれます。", citationIds: ["c2"] },
    ],
    provisional: null,
    inferredContact: null,
  };
}

describe("validateModelOutput", () => {
  it("候補の案件と資料に合う出力を受け付け、選んだ案件を返す", () => {
    expect(validateModelOutput(validOutput(), [PILOT, ROLLOUT])).toEqual({ ok: true, project: PILOT });
  });

  it("候補にない projectId を拒否する", () => {
    const output = { ...validOutput(), projectId: "prj_other_org" };
    expect(validateModelOutput(output, [PILOT, ROLLOUT])).toEqual({ ok: false, reason: "unknown_project" });
  });

  it("選んだ案件以外の sourceId を拒否する（ほかの候補の案件の資料も含む）", () => {
    const output = validOutput();
    output.citations[0] = { id: "c1", sourceId: "src_proposal", quote: "対象は全部門の約300名。" };
    expect(validateModelOutput(output, [PILOT, ROLLOUT])).toEqual({ ok: false, reason: "unknown_source" });

    output.citations[0] = { id: "c1", sourceId: "src_missing", quote: "12/14" };
    expect(validateModelOutput(output, [PILOT])).toEqual({ ok: false, reason: "unknown_source" });
  });

  it("資料本文の部分文字列でない quote を拒否する（言い換え・空・前後の空白以外の違い）", () => {
    for (const quote of ["12月14日にB社へ提供予定", "12/14に B社へ提供予定", "", "   "]) {
      const output = validOutput();
      output.citations[0] = { id: "c1", sourceId: "src_chat", quote };
      expect(validateModelOutput(output, [PILOT]), quote).toEqual({ ok: false, reason: "quote_not_found" });
    }
  });

  it("前後の空白だけ違う quote は受け付ける", () => {
    const output = validOutput();
    output.citations[0] = { id: "c1", sourceId: "src_chat", quote: "\n 12/14にB社へ提供予定 " };
    expect(validateModelOutput(output, [PILOT]).ok).toBe(true);
  });

  it("存在しない citationIds を拒否する", () => {
    const output = validOutput();
    output.segments[2] = { text: "初回トレーニング1回が含まれます。", citationIds: ["c3"] };
    expect(validateModelOutput(output, [PILOT])).toEqual({ ok: false, reason: "unknown_citation" });
  });

  it.each([
    "提供開始日は12月14日です。",
    "提供開始日は１２月１４日です。",
    "12/14に提供します。",
    "2026-12-14に提供します。",
    "2026年12月を予定しています。",
    "12月中旬を予定しています。",
    "料金は月額100,000円です。",
    "料金は10万円です。",
    "料金は¥10,000です。",
    "It will be available on December 14.",
    "It will be available on Dec. 14th.",
    "It will be available on 14 December.",
    "The fee is $500 per month.",
    "The fee is 100,000 yen per month.",
  ])("根拠のない日付・金額を含む文を拒否する: %s", (text) => {
    const output = validOutput();
    output.segments.push({ text, citationIds: [] });
    expect(validateModelOutput(output, [PILOT])).toEqual({ ok: false, reason: "unsupported_fact" });
  });

  it.each([
    "提供開始日は現在確認中です。",
    "期間は3か月です。",
    "初回トレーニング1回が含まれます。",
    "May I ask about your schedule?",
    "The start date is being confirmed.",
  ])("日付・金額を含まない文は根拠がなくても受け付ける: %s", (text) => {
    const output = validOutput();
    output.segments.push({ text, citationIds: [] });
    expect(validateModelOutput(output, [PILOT]).ok).toBe(true);
  });
});

describe("containsDateOrAmount", () => {
  it("数字だけの文や回数・期間は日付・金額とみなさない", () => {
    expect(containsDateOrAmount("対象は約300名です。")).toBe(false);
    expect(containsDateOrAmount("期間は3ヶ月です。")).toBe(false);
  });
});

describe("numberCitations", () => {
  it("返信案の中で初めて使われた順に ①② を振り、使われなかった引用は捨てる", () => {
    const output: ModelOutput = {
      projectId: "prj_pilot",
      citations: [
        { id: "unused", sourceId: "src_chat", quote: "環境準備" },
        { id: "c_training", sourceId: "src_contract", quote: " 初回トレーニング1回を含む。" },
        { id: "c_date", sourceId: "src_chat", quote: "12/14にB社へ提供予定" },
      ],
      segments: [
        { text: "佐藤様\n\n", citationIds: [] },
        { text: "提供開始日は12月14日です。", citationIds: ["c_date"] },
        { text: "初回トレーニング1回が含まれます。", citationIds: ["c_training", "c_training"] },
        { text: "以上、12月14日の提供と研修についてです。", citationIds: ["c_training", "c_date"] },
      ],
      provisional: null,
      inferredContact: null,
    };

    expect(numberCitations(output, PILOT.sources)).toEqual({
      sources: [
        {
          ref: 1,
          origin: "source",
          sourceId: "src_chat",
          kind: "internal_chat",
          name: CHAT.name,
          quote: "12/14にB社へ提供予定",
        },
        {
          ref: 2,
          origin: "source",
          sourceId: "src_contract",
          kind: "contract",
          name: CONTRACT.name,
          quote: "初回トレーニング1回を含む。",
        },
      ],
      segments: [
        { text: "佐藤様\n\n", refs: [] },
        { text: "提供開始日は12月14日です。", refs: [1] },
        { text: "初回トレーニング1回が含まれます。", refs: [2] },
        { text: "以上、12月14日の提供と研修についてです。", refs: [2, 1] },
      ],
    });
  });

  it("検証していない引用には例外を投げる", () => {
    const output = validOutput();
    output.segments.push({ text: "x", citationIds: ["missing"] });
    expect(() => numberCitations(output, PILOT.sources)).toThrow();
  });
});

describe("toPlainText", () => {
  it("文をそのままつなぎ、①② の番号を含まない", () => {
    const { segments } = numberCitations(validOutput(), PILOT.sources);
    const text = toPlainText(segments);
    expect(text).toBe("佐藤様\n\n提供開始日は12月14日です。初回トレーニング1回が含まれます。");
    expect(text).not.toMatch(/[①-⑳]/);
  });

  it("文がなければ空文字", () => {
    expect(toPlainText([])).toBe("");
  });
});
