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
