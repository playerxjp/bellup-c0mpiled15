import { describe, expect, it } from "vitest";
import { buildReplyPrompt, type ReplyPromptInput } from "./prompt";
import { NAMELESS_JA_EXAMPLE, TOGAMI_JA_EXAMPLE } from "./provisional-examples";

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

/** #24 のプロンプト（この PR の前）の system の末尾。仮の案件の指示を足さなければ、ここで終わる */
const SYSTEM_24_END = "- text に ①② などの番号・引用の記号・資料の名前を入れない（番号は画面が付ける）。";

/** 設計メモの「プロンプトに足す指示」 */
const PROVISIONAL_INSTRUCTIONS = [
  "projectId を null にし、provisional を埋める",
  "返信対象と指示だけ",
  '"reply_target"',
  '"instruction"',
  "「確認する」と書かれたこと",
  "参加する・引き受ける・日時・金額・条件を確定させる文",
  "確認して改めて連絡すること",
  "<instruction> がはっきり確定を求めたとき",
  "宛名を書かない",
];

describe("buildReplyPrompt（仮の案件）", () => {
  it("allowProvisional が false（省略を含む）で相手が登録済みなら #24 のプロンプトと同じ", () => {
    const omitted = buildReplyPrompt(INPUT);
    expect(buildReplyPrompt({ ...INPUT, allowProvisional: false })).toEqual(omitted);
    expect(omitted.system.endsWith(SYSTEM_24_END)).toBe(true);
    expect(omitted.system).not.toContain("provisional");
    expect(omitted.system).not.toContain("inferredContact");
    expect(omitted.user).toBe(
      [
        "<contact>B社 の 佐藤 一郎（情報システム担当者）</contact>",
        [
          "<projects>",
          '<project id="prj_pilot" name="B社・パイロット導入">',
          "<summary>B社チームへの自社SaaSの試験導入</summary>",
          '<source id="src_chat" kind="社内チャット" name="社内Slack・B社パイロット">',
          "12/14にB社へ提供予定。",
          "</source>",
          '<source id="src_contract" kind="契約書" name="契約書 &quot;B社&quot;">',
          "初回トレーニング1回を含む。",
          "</source>",
          "</project>",
          "</projects>",
        ].join("\n"),
        `<target>\n${INPUT.targetText}\n</target>`,
        "<instruction>日程は確認中と伝えて</instruction>",
        "<target> への返信案を作ってください。",
      ].join("\n\n"),
    );
  });

  it("allowProvisional が true なら、設計メモの「プロンプトに足す指示」を system に足す", () => {
    const { system } = buildReplyPrompt({ ...INPUT, allowProvisional: true });
    expect(system.startsWith(buildReplyPrompt(INPUT).system)).toBe(true);
    for (const text of PROVISIONAL_INSTRUCTIONS) expect(system).toContain(text);
    expect(system).not.toContain("inferredContact に");
  });

  it("相手が未登録（client・contact が null）なら、inferredContact を埋める指示と宛名の指示を足し、相手を未登録と書く", () => {
    const { system, user } = buildReplyPrompt({ ...INPUT, client: null, contact: null });
    expect(system).toContain("inferredContact に");
    expect(system).toContain("読み取れない項目は null");
    expect(system).toContain("宛名を書かない");
    expect(system).not.toContain("projectId を null にし");
    expect(user).toContain("<contact>未登録（<target> から読み取る）</contact>");
    expect(user).not.toContain("佐藤 一郎（");
  });

  it("client だけ・contact だけが null でも未登録として扱う", () => {
    expect(buildReplyPrompt({ ...INPUT, client: null }).system).toContain("inferredContact に");
    expect(buildReplyPrompt({ ...INPUT, contact: null }).system).toContain("inferredContact に");
  });

  it("戸上さんの例（登録済み・案件 0 件）は、候補の案件がないことと仮の案件の指示を渡す", () => {
    const { system, user } = buildReplyPrompt({
      ...TOGAMI_JA_EXAMPLE,
      client: { name: "c0mpiled" },
      contact: { name: "戸上", title: null },
      projects: [],
      allowProvisional: true,
    });
    for (const text of PROVISIONAL_INSTRUCTIONS) expect(system).toContain(text);
    expect(system).not.toContain("inferredContact に");
    expect(user).toContain("<contact>c0mpiled の 戸上</contact>");
    expect(user).toContain("<projects>\n（候補の案件はありません）\n</projects>");
    expect(user).toContain(TOGAMI_JA_EXAMPLE.targetText);
    expect(user).toContain(`<instruction>${TOGAMI_JA_EXAMPLE.instruction}</instruction>`);
  });

  it("名前のない依頼（未登録・案件 0 件）は両方の指示を足す", () => {
    const { system } = buildReplyPrompt({
      ...NAMELESS_JA_EXAMPLE,
      client: null,
      contact: null,
      projects: [],
      allowProvisional: true,
    });
    for (const text of PROVISIONAL_INSTRUCTIONS) expect(system).toContain(text);
    expect(system).toContain("inferredContact に");
  });
});
