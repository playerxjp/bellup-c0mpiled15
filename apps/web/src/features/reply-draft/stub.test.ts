import { describe, expect, it } from "vitest";
import { validateModelOutput } from "./citations";
import type { ReplyPromptInput } from "./prompt";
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
