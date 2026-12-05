import { describe, expect, it } from "vitest";
import { buildReplyPrompt, type ReplyPromptInput } from "./prompt";

const INPUT: ReplyPromptInput = {
  targetText: "開始日と研修について教えてください。\n佐藤 一郎 <sato@b-sha.example>",
  instruction: "  日程は確認中と伝えて ",
  client: { name: "B社" },
  contact: { name: "佐藤 一郎", title: "情報システム担当者" },
  projects: [
    {
      id: "prj_pilot",
      name: "B社・パイロット導入",
      summary: "B社チームへの自社SaaSの試験導入",
      sources: [
        { id: "src_chat", kind: "internal_chat", name: "社内Slack・B社パイロット", body: "12/14にB社へ提供予定。" },
        { id: "src_contract", kind: "contract", name: '契約書 "B社"', body: "初回トレーニング1回を含む。" },
      ],
    },
  ],
};

describe("buildReplyPrompt", () => {
  it("返信対象・指示・相手と案件・資料（種類・名前・本文と sourceId）を user に入れる", () => {
    const { user } = buildReplyPrompt(INPUT);
    expect(user).toContain(INPUT.targetText);
    expect(user).toContain("<instruction>日程は確認中と伝えて</instruction>");
    expect(user).toContain("B社 の 佐藤 一郎（情報システム担当者）");
    expect(user).toContain('<project id="prj_pilot" name="B社・パイロット導入">');
    expect(user).toContain("B社チームへの自社SaaSの試験導入");
    expect(user).toContain('<source id="src_chat" kind="社内チャット" name="社内Slack・B社パイロット">');
    expect(user).toContain("12/14にB社へ提供予定。");
    expect(user).toContain('<source id="src_contract" kind="契約書" name="契約書 &quot;B社&quot;">');
  });

  it("system は入力によらず同じで、設計メモの 4 つの指示を含む", () => {
    const { system } = buildReplyPrompt(INPUT);
    expect(buildReplyPrompt({ ...INPUT, targetText: "Hello", instruction: "" }).system).toBe(system);
    expect(system).toContain("返信対象と同じ言語で書く");
    expect(system).toContain("資料に書かれている場合だけ書き、その文に根拠の引用を付ける");
    expect(system).toContain("「確認中」");
    expect(system).toContain("社内向けの予定や事情");
    expect(system).toContain("<instruction> があれば、それを最優先する");
  });

  it("立場がなければ括弧を付けない", () => {
    const { user } = buildReplyPrompt({ ...INPUT, contact: { name: "佐藤 一郎", title: null } });
    expect(user).toContain("<contact>B社 の 佐藤 一郎</contact>");
  });
});
