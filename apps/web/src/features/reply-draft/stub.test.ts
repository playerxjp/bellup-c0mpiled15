import { describe, expect, it } from "vitest";
import { validateModelOutput } from "./citations";
import type { ReplyPromptInput } from "./prompt";
import { validateProvisionalOutput } from "./provisional";
import {
  NAMELESS_JA_EXAMPLE,
  type ProvisionalExample,
  STUB_PROVISIONAL_COMMIT_INSTRUCTION,
  STUB_PROVISIONAL_INSTRUCTION,
  TOGAMI_EN_EXAMPLE,
  TOGAMI_JA_EXAMPLE,
  UNREGISTERED_SENDER_EXAMPLE,
} from "./provisional-examples";
import type { ModelOutput } from "./schema";
import { createStubOutput } from "./stub";

const INPUT: ReplyPromptInput = {
  targetText: "提供開始日を教えてください。",
  instruction: "開始日と研修の条件を短く伝えて",
  client: { name: "B社" },
  contact: { name: "田中 花子", title: "経営企画" },
  projects: [
    {
      id: "prj_pilot",
      name: "B社・パイロット導入",
      summary: "",
      sources: [
        { id: "src_chat", kind: "internal_chat", name: "chat", body: "1/5は社内検証、1/20にB社へ提供する予定です。" },
        { id: "src_contract", kind: "contract", name: "contract", body: "本契約には、初回トレーニング2回を含む。" },
      ],
    },
    { id: "prj_rollout", name: "B社・全社展開の検討", summary: "", sources: [] },
  ],
};

describe("createStubOutput", () => {
  it("渡された資料の本文から引用を作るので、文言が変わっても検証を通る", () => {
    const output = createStubOutput(INPUT);
    expect(output).not.toBeNull();
    if (!output) return;
    expect(output.projectId).toBe("prj_pilot");
    expect(output.citations.map((citation) => citation.quote)).toEqual([
      "1/20にB社へ提供",
      "初回トレーニング2回を含む",
    ]);
    expect(output.segments.map((segment) => segment.text).join("")).toContain("1月20日");
    expect(output.segments[0]?.text.startsWith("田中様")).toBe(true);
    expect(validateModelOutput(output, INPUT.projects).ok).toBe(true);
  });

  it("資料に提供日・研修の条件がなければ、日付のない応答で検証を通る", () => {
    const input = { ...INPUT, projects: [INPUT.projects[1]] } as ReplyPromptInput;
    const output = createStubOutput(input);
    expect(output?.citations).toEqual([]);
    expect(output && validateModelOutput(output, input.projects).ok).toBe(true);
  });

  it("「__fail__」（前後の空白を除く）は null", () => {
    expect(createStubOutput({ ...INPUT, instruction: " __fail__ " })).toBeNull();
  });
});

describe("createStubOutput の追加した資料（docs/designdoc/reply-attachments.md の「テストで AI の応答を差し替える」）", () => {
  // B社の例（prisma/seed.ts と同じ文言）
  const B_SHA: ReplyPromptInput = {
    targetText: "パイロットの提供開始日はいつになりますでしょうか。",
    instruction: "開始日と研修の条件を短く伝えて",
    client: { name: "B社" },
    contact: { name: "佐藤 一郎", title: "情報システム担当者" },
    projects: [
      {
        id: "prj_pilot",
        name: "B社・パイロット導入",
        summary: "",
        sources: [
          {
            id: "src_chat",
            kind: "internal_chat",
            name: "社内Slack",
            body: "山本: 12/10は社内検証、12/14にB社へ提供予定。",
          },
          {
            id: "src_contract",
            kind: "contract",
            name: "契約書",
            body: "第4条（支援）本パイロットには、初回トレーニング1回を含む。",
          },
        ],
      },
    ],
  };
  const PASTED = {
    id: "attachment:1",
    kind: "internal_chat",
    name: "貼り付けた会話",
    body: "鈴木: 12/10は社内検証、12/14にB社へ提供予定",
  } as const;

  /** サーバーが検証に渡す形（候補の各案件の sources の後ろに追加した資料を並べる） */
  const withAttachments = (input: ReplyPromptInput) =>
    input.projects.map((project) => ({ ...project, sources: [...project.sources, ...(input.attachments ?? [])] }));

  it("追加した資料を先に探すので、① は追加した資料からの引用になる", () => {
    const input = { ...B_SHA, attachments: [PASTED] };
    const output = createStubOutput(input);
    expect(output?.citations[0]).toEqual({ id: "c1", sourceId: "attachment:1", quote: "12/14にB社へ提供" });
    expect(output?.segments.map((segment) => segment.text).join("")).toContain("12月14日");
    // ② は追加した資料にないので、登録済みの資料（後に探す）から
    expect(output?.citations[1]?.sourceId).toBe("src_contract");
    expect(output && validateModelOutput(output, withAttachments(input)).ok).toBe(true);
  });

  it("研修の条件を含む資料を追加すると、② も追加した資料からの引用になる", () => {
    const contract = {
      id: "attachment:2",
      kind: "contract",
      name: "契約書.pdf",
      body: "初回トレーニング1回を含む。",
    } as const;
    const input = { ...B_SHA, attachments: [PASTED, contract] };
    const output = createStubOutput(input);
    expect(output?.citations.map((citation) => citation.sourceId)).toEqual(["attachment:1", "attachment:2"]);
    expect(output && validateModelOutput(output, withAttachments(input)).ok).toBe(true);
  });

  it("attachments が空・省略なら今の応答のまま", () => {
    const output = createStubOutput(B_SHA);
    expect(output?.citations.map((citation) => citation.sourceId)).toEqual(["src_chat", "src_contract"]);
    expect(createStubOutput({ ...B_SHA, attachments: [] })).toEqual(output);
  });
});

/** シードの戸上さん（登録済み・案件 0 件）として渡す */
function asTogami(example: ProvisionalExample): ReplyPromptInput {
  return {
    ...example,
    client: { name: "c0mpiled" },
    contact: { name: "戸上", title: null },
    projects: [],
    allowProvisional: true,
  };
}

/** 未登録の相手（案件 0 件）として渡す */
function asUnregistered(example: ProvisionalExample): ReplyPromptInput {
  return { ...example, client: null, contact: null, projects: [], allowProvisional: true };
}

function textOf(output: ModelOutput | null): string {
  return output?.segments.map((segment) => segment.text).join("") ?? "";
}

function expectProvisional(output: ModelOutput | null, input: ReplyPromptInput): ModelOutput {
  expect(output).not.toBeNull();
  if (!output) throw new Error("output is null");
  expect(output.projectId).toBeNull();
  expect(output.provisional).not.toBeNull();
  expect(validateProvisionalOutput(output, input)).toEqual({ ok: true });
  return output;
}

describe("createStubOutput（仮の案件）", () => {
  it("戸上さんの例（案件 0 件）は、返信対象と指示から引用した仮の案件の応答を返し、検証を通る", () => {
    const input = asTogami(TOGAMI_JA_EXAMPLE);
    const output = expectProvisional(createStubOutput(input), input);
    expect(output.citations).toEqual([
      {
        id: "c1",
        sourceId: "reply_target",
        quote: "c0mpiled-15: SanFransokyo #3に審査員として参加いただけませんか？",
      },
      { id: "c2", sourceId: "instruction", quote: TOGAMI_JA_EXAMPLE.instruction },
    ]);
    expect(output.provisional?.pending).toEqual(["日程（当日の予定）"]);
    expect(output.provisional?.known.every((item) => item.citationIds.length > 0)).toBe(true);
    expect(output.provisional?.projectName).toContain("c0mpiled-15");
    expect(output.inferredContact).toBeNull();
    const text = textOf(output);
    expect(text.startsWith("戸上様")).toBe(true);
    expect(text).toContain("参加したい");
    expect(text).toContain("改めてご連絡");
  });

  it("英語の返信対象には英語で返し、差出人の行の名前を宛名にする", () => {
    const input = asTogami(TOGAMI_EN_EXAMPLE);
    const output = expectProvisional(createStubOutput(input), input);
    const text = textOf(output);
    expect(text.startsWith("Dear Togami,")).toBe(true);
    expect(text).toMatch(/love to/);
    expect(text).toMatch(/get back/);
    expect(text).not.toMatch(/[\u3040-\u30ff]/);
    expect(output.provisional?.pending).toEqual(["日程（当日の予定）"]);
  });

  it("返信対象に相手の名前がなければ宛名を書かず、推測した相手はすべて null", () => {
    const input = asUnregistered(NAMELESS_JA_EXAMPLE);
    const output = expectProvisional(createStubOutput(input), input);
    expect(textOf(output).startsWith("ご連絡いただきありがとうございます。")).toBe(true);
    expect(textOf(output)).not.toContain("様");
    expect(output.inferredContact).toEqual({ clientName: null, contactName: null, contactTitle: null });
  });

  it("登録済みの相手でも、返信対象に名前がなければ宛名を書かない", () => {
    const input = { ...asTogami(NAMELESS_JA_EXAMPLE) };
    const output = expectProvisional(createStubOutput(input), input);
    expect(textOf(output)).not.toContain("戸上");
  });

  it("未登録の差出人は、差出人の行から名前を推測し、立場は null。指示が空なら指示を引用しない", () => {
    const input = asUnregistered(UNREGISTERED_SENDER_EXAMPLE);
    const output = expectProvisional(createStubOutput(input), input);
    expect(output.inferredContact).toEqual({ clientName: null, contactName: "森", contactTitle: null });
    expect(textOf(output).startsWith("森様")).toBe(true);
    expect(output.citations.map((citation) => citation.sourceId)).toEqual(["reply_target"]);
  });

  it("案件のある相手でも、指示が __provisional__ なら仮の案件の応答を返す（指示は引用しない）", () => {
    const input = {
      ...INPUT,
      targetText: "田中です。新しいご相談があります。",
      instruction: STUB_PROVISIONAL_INSTRUCTION,
      allowProvisional: true,
    };
    const output = expectProvisional(createStubOutput(input), input);
    expect(textOf(output).startsWith("田中様")).toBe(true);
    expect(output.citations.map((citation) => citation.sourceId)).toEqual(["reply_target"]);
  });

  it("案件を選び直したとき（allowProvisional が false）の __provisional__ は、案件の応答を返す", () => {
    const output = createStubOutput({ ...INPUT, instruction: STUB_PROVISIONAL_INSTRUCTION, allowProvisional: false });
    expect(output?.projectId).toBe("prj_pilot");
    expect(output && validateModelOutput(output, INPUT.projects).ok).toBe(true);
  });

  it("__provisional_commit__ は、返信対象だけを根拠にした「参加します」を含み、検証で拒否される", () => {
    for (const input of [
      asTogami({ ...TOGAMI_JA_EXAMPLE, instruction: STUB_PROVISIONAL_COMMIT_INSTRUCTION }),
      asTogami({ ...TOGAMI_EN_EXAMPLE, instruction: STUB_PROVISIONAL_COMMIT_INSTRUCTION }),
      { ...INPUT, instruction: STUB_PROVISIONAL_COMMIT_INSTRUCTION, allowProvisional: true },
    ]) {
      const output = createStubOutput(input);
      expect(output?.projectId).toBeNull();
      expect(output && validateProvisionalOutput(output, input)).toEqual({
        ok: false,
        reason: "unsupported_commitment",
      });
    }
  });

  it("#24 の指示の応答は変わらない（allowProvisional が true でも）", () => {
    for (const allowProvisional of [undefined, false, true]) {
      const output = createStubOutput({ ...INPUT, allowProvisional });
      expect(output).toEqual({
        projectId: "prj_pilot",
        citations: [
          { id: "c1", sourceId: "src_chat", quote: "1/20にB社へ提供" },
          { id: "c2", sourceId: "src_contract", quote: "初回トレーニング2回を含む" },
        ],
        segments: [
          { text: "田中様\n\nお世話になっております。\n\n", citationIds: [] },
          { text: "提供開始日は1月20日を予定しております。", citationIds: ["c1"] },
          { text: "初回トレーニング2回が含まれております。", citationIds: ["c2"] },
          { text: "\n\nどうぞよろしくお願いいたします。", citationIds: [] },
        ],
        provisional: null,
        inferredContact: null,
      });
      const pending = createStubOutput({ ...INPUT, instruction: "日程は確認中と伝えて", allowProvisional });
      expect(pending?.projectId).toBe("prj_pilot");
      expect(textOf(pending)).toContain("提供開始日は現在確認中です。");
    }
  });

  it("未登録の相手で既存の案件を選んだときは、案件の応答を返し、名前がなければ宛名を書かない", () => {
    const output = createStubOutput({ ...INPUT, client: null, contact: null });
    expect(output?.projectId).toBe("prj_pilot");
    expect(textOf(output).startsWith("お世話になっております。")).toBe(true);
    expect(output && validateModelOutput(output, INPUT.projects).ok).toBe(true);
  });
});
