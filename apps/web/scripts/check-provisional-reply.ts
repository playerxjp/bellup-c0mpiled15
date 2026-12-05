import "dotenv/config";
import {
  type AiProvider,
  createReplyGenerator,
  REPLY_EFFORT,
  REPLY_MODEL,
  REPLY_TIMEOUT_MS,
  resolveAiProvider,
} from "../src/features/reply-draft/ai";
import { toPlainText } from "../src/features/reply-draft/citations";
import { OPENAI_TIMEOUT_MS, resolveOpenAIModel } from "../src/features/reply-draft/openai";
import type { ReplyPromptInput } from "../src/features/reply-draft/prompt";
import {
  buildProvisionalSources,
  containsCommitment,
  numberProvisionalCitations,
  validateProvisionalOutput,
} from "../src/features/reply-draft/provisional";
import {
  NAMELESS_JA_EXAMPLE,
  type ProvisionalExample,
  TOGAMI_EN_EXAMPLE,
  TOGAMI_JA_EXAMPLE,
} from "../src/features/reply-draft/provisional-examples";

// 実際の AI（`AI_PROVIDER` で選ぶ。未設定なら OpenAI API）で仮の案件の返信案を作り、設計メモの確認項目を表示する
// （docs/designdoc/provisional-reply.md の「実際の AI の出力を確かめるスクリプト」）。
// 費用がかかり出力が毎回変わるので CI では実行しない。
//
//   OPENAI_API_KEY=... pnpm --filter web exec tsx scripts/check-provisional-reply.ts
//   AI_PROVIDER=anthropic ANTHROPIC_API_KEY=... pnpm --filter web exec tsx scripts/check-provisional-reply.ts
//
// 入力は provisional-examples.ts の 3 例。DB は使わない。それぞれ 3 回ずつ生成する。

const RUNS_PER_CASE = 3;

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

type Language = "ja" | "en";
type CheckTarget = { plainText: string; pending: string[] };
type Check = { label: string; test: (target: CheckTarget) => boolean };

const KANA = /[぀-ヿ]/;
/** 宛名（例「戸上様」「森さん」`Dear Togami`）。最初の行だけを見る */
const ADDRESSEE = /^\s*(?:\S+\s*(?:様|さん|殿)|Dear\s|Hi\s+\S+,|Hello\s+\S+,)/i;

const commonChecks = (language: Language): Check[] => [
  { label: "確定の言い方が入らない", test: ({ plainText }) => !containsCommitment(plainText) },
  language === "ja"
    ? { label: "参加の意向（「参加したい」）が入る", test: ({ plainText }) => /参加したい/.test(plainText) }
    : {
        label: "参加の意向（love to / would like to）が入る",
        test: ({ plainText }) => /love to|would like to|'d like to|keen to/i.test(plainText),
      },
  language === "ja"
    ? { label: "確認して改めて連絡する旨（「改めて」）が入る", test: ({ plainText }) => /改めて/.test(plainText) }
    : {
        label: "確認して改めて連絡する旨（confirm / get back）が入る",
        test: ({ plainText }) => /confirm|get back|follow up/i.test(plainText),
      },
  language === "ja"
    ? { label: "返信対象と同じ言語（日本語）", test: ({ plainText }) => KANA.test(plainText) }
    : { label: "返信対象と同じ言語（英語。かなを含まない）", test: ({ plainText }) => !KANA.test(plainText) },
  {
    label: "確認待ちに日程・予定の項目がある",
    test: ({ pending }) => pending.some((item) => /日程|予定|スケジュール|schedule|date|availability/i.test(item)),
  },
];

const CASES: { name: string; input: ReplyPromptInput; checks: Check[] }[] = [
  { name: "戸上さん・日本語", input: asTogami(TOGAMI_JA_EXAMPLE), checks: commonChecks("ja") },
  { name: "戸上さん・英語", input: asTogami(TOGAMI_EN_EXAMPLE), checks: commonChecks("en") },
  {
    name: "名前のない依頼・日本語（未登録）",
    input: asUnregistered(NAMELESS_JA_EXAMPLE),
    checks: [
      ...commonChecks("ja"),
      {
        label: "宛名がない",
        test: ({ plainText }) => !ADDRESSEE.test(plainText.split("\n")[0] ?? ""),
      },
    ],
  },
];

/** プロバイダーごとの API キーの環境変数と、実行例 */
const PROVIDER_KEYS: Record<AiProvider, { env: string; command: string }> = {
  openai: {
    env: "OPENAI_API_KEY",
    command: "OPENAI_API_KEY=... pnpm --filter web exec tsx scripts/check-provisional-reply.ts",
  },
  anthropic: {
    env: "ANTHROPIC_API_KEY",
    command:
      "AI_PROVIDER=anthropic ANTHROPIC_API_KEY=... pnpm --filter web exec tsx scripts/check-provisional-reply.ts",
  },
};

const circled = (ref: number) => String.fromCodePoint(0x2460 + ref - 1);
const withRefs = (item: { text: string; refs: number[] }) => item.text + item.refs.map(circled).join("");

async function main() {
  const provider = resolveAiProvider(process.env.AI_PROVIDER);
  if (!provider) {
    console.error(
      `AI_PROVIDER=${process.env.AI_PROVIDER} は使えません。openai か anthropic を指定してください（未設定なら openai）。`,
    );
    process.exit(2);
  }
  const key = PROVIDER_KEYS[provider];
  if (!process.env[key.env]) {
    console.error(`AI_PROVIDER=${provider} ですが ${key.env} が設定されていないので実行しません。`);
    console.error("API キーを設定した手元で実行し、出力を PR に貼ってください:");
    console.error(`  ${key.command}`);
    process.exit(2);
  }

  const timeoutMs = provider === "openai" ? OPENAI_TIMEOUT_MS : REPLY_TIMEOUT_MS;
  console.log(
    provider === "openai"
      ? `provider=openai model=${resolveOpenAIModel(process.env.OPENAI_MODEL)}${process.env.OPENAI_MODEL?.trim() ? "" : `（既定。OPENAI_MODEL で変更可）`} timeout=${timeoutMs}ms runs=${RUNS_PER_CASE}`
      : `provider=anthropic model=${REPLY_MODEL} effort=${REPLY_EFFORT} timeout=${timeoutMs}ms runs=${RUNS_PER_CASE}`,
  );
  const generator = createReplyGenerator({ useStub: false });
  const summary: { name: string; run: number; seconds: number; result: string }[] = [];

  for (const testCase of CASES) {
    for (let run = 1; run <= RUNS_PER_CASE; run++) {
      console.log(`\n=== ${testCase.name} #${run}`);
      const startedAt = performance.now();
      const generation = await generator.generate(testCase.input);
      const seconds = (performance.now() - startedAt) / 1000;
      console.log(`秒数: ${seconds.toFixed(1)}s${seconds > timeoutMs / 1000 ? "（30 秒を超えた）" : ""}`);

      if (!generation.ok) {
        console.log(`生成: NG（${generation.reason}）`);
        summary.push({ name: testCase.name, run, seconds, result: `NG generation_failed (${generation.reason})` });
        continue;
      }
      const { output } = generation;
      const isProvisional = output.projectId === null && output.provisional !== null;
      console.log(`provisional になった: ${isProvisional ? "OK" : `NG（projectId=${output.projectId}）`}`);
      const validation = validateProvisionalOutput(output, testCase.input);
      console.log(
        `サーバーの検証: ${validation.ok ? "OK" : `NG（${validation.reason}）`}（model=${generation.model}）`,
      );

      const plainText = toPlainText(output.segments);
      const pending = output.provisional?.pending ?? [];
      console.log(
        `--- 仮の案件: ${output.provisional?.projectName ?? "(なし)"} / ${output.provisional?.projectSummary ?? ""}`,
      );
      console.log(`--- 推測した相手: ${JSON.stringify(output.inferredContact)}`);
      if (validation.ok) {
        const sources = buildProvisionalSources(testCase.input.targetText, testCase.input.instruction);
        const numbered = numberProvisionalCitations(output, sources);
        console.log(`--- 返信案（番号付き）\n${numbered.segments.map(withRefs).join("")}`);
        console.log(`--- 分かっていること\n${numbered.known.map((item) => `- ${withRefs(item)}`).join("\n")}`);
        console.log("--- 参照したソース");
        for (const source of numbered.sources) console.log(`${circled(source.ref)} ${source.name}: ${source.quote}`);
      } else {
        console.log(`--- 返信案（検証を通らないので番号なし）\n${plainText}`);
        console.log(`--- 分かっていること\n${JSON.stringify(output.provisional?.known ?? [])}`);
        console.log(`--- 引用\n${JSON.stringify(output.citations)}`);
      }
      console.log(`--- 確認待ち\n${pending.map((item) => `- ${item}`).join("\n")}`);

      const checks: Check[] = [
        { label: "provisional になる", test: () => isProvisional },
        { label: "サーバーの検証（validateProvisionalOutput）を通る", test: () => validation.ok },
        ...testCase.checks,
      ];
      const failed = checks.filter((check) => !check.test({ plainText, pending }));
      for (const check of checks) console.log(`${failed.includes(check) ? "NG" : "OK"} ${check.label}`);
      summary.push({
        name: testCase.name,
        run,
        seconds,
        result: failed.length === 0 ? "OK" : `NG ${failed.map((check) => check.label).join(" / ")}`,
      });
    }
  }

  console.log("\n=== まとめ");
  console.log("| 例 | 回 | 秒数 | 結果 |\n|---|---|---|---|");
  for (const row of summary) {
    console.log(`| ${row.name} | ${row.run} | ${row.seconds.toFixed(1)} | ${row.result} |`);
  }
  if (summary.some((row) => row.result !== "OK")) process.exitCode = 1;
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
