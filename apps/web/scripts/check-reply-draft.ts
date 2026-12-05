import "dotenv/config";
import {
  type AiProvider,
  createReplyGenerator,
  generateCheckedReply,
  REPLY_EFFORT,
  REPLY_MODEL,
  REPLY_TIMEOUT_MS,
  resolveAiProvider,
} from "../src/features/reply-draft/ai";
import { numberCitations, toPlainText } from "../src/features/reply-draft/citations";
import { OPENAI_TIMEOUT_MS, resolveOpenAIModel } from "../src/features/reply-draft/openai";
import type { ReplyPromptInput } from "../src/features/reply-draft/prompt";
import type { CandidateProject } from "../src/features/reply-draft/types";

// 実際の AI（`AI_PROVIDER` で選ぶ。未設定なら OpenAI API）で返信案を作り、設計メモの確認項目を表示する
// （docs/designdoc/reply-draft.md の「テストで AI の応答を差し替える」）。費用がかかり出力が毎回変わるので CI では実行しない。
//
//   OPENAI_API_KEY=... pnpm --filter web exec tsx scripts/check-reply-draft.ts
//   AI_PROVIDER=anthropic ANTHROPIC_API_KEY=... pnpm --filter web exec tsx scripts/check-reply-draft.ts
//
// 入力はシード（prisma/seed.ts）と同じ B社の例と、英語のデモ用データ（docs/designdoc/demo-english.md の「データ」の
// Company B・Emily Carter）。DB は使わない。日本語 2 例と英語 3 例を 3 回ずつ生成する。

const RUNS_PER_CASE = 3;

const PILOT: CandidateProject = {
  id: "prj_pilot",
  name: "B社・パイロット導入",
  summary: "B社チームへの自社SaaSの試験導入",
  sources: [
    {
      id: "src_chat",
      kind: "internal_chat",
      name: "社内Slack・B社パイロット",
      body: [
        "山本: B社パイロットの環境準備、順調です。",
        "鈴木: ありがとうございます。日程を固めましょう。",
        "山本: 12/10は社内検証、12/14にB社へ提供予定。",
        "鈴木: 了解です。トレーニングの日程は提供後に調整します。",
      ].join("\n"),
    },
    {
      id: "src_contract",
      kind: "contract",
      name: "締結済み契約書・B社パイロット",
      body: [
        "第1条（目的）本契約は、B社チームへの自社SaaSの試験導入（以下「本パイロット」）の条件を定める。",
        "第2条（期間）本パイロットの期間は、提供開始日から3か月間とする。",
        "第3条（料金）本パイロットの料金は月額100,000円（税別）とする。",
        "第4条（支援）本パイロットには、初回トレーニング1回を含む。追加のトレーニングは別途見積もりとする。",
        "第5条（秘密保持）両当事者は、本パイロットで知り得た相手方の情報を第三者に開示しない。",
      ].join("\n"),
    },
  ],
};

const BASE = {
  client: { name: "B社" },
  contact: { name: "佐藤 一郎", title: "情報システム担当者" },
  projects: [PILOT],
} satisfies Omit<ReplyPromptInput, "targetText" | "instruction">;

const JA_TARGET = [
  "From: 佐藤 一郎 <sato@b-sha.example>",
  "件名: パイロットの開始日について",
  "",
  "お世話になっております。B社の佐藤です。",
  "パイロットの提供開始日はいつになりますでしょうか。",
  "また、トレーニングは契約に含まれていますか。",
].join("\n");

const EN_TARGET = [
  "From: Ichiro Sato <sato@b-sha.example>",
  "Subject: Pilot start date",
  "",
  "Hi, this is Sato from B-sha.",
  "Could you tell me when the pilot will be available to us,",
  "and whether training is included in the contract?",
].join("\n");

// 英語のデモ用データ（docs/designdoc/demo-english.md の「データ」）
const EN_PILOT: CandidateProject = {
  id: "prj_pilot_en",
  name: "Company B - Pilot rollout",
  summary: "Trial rollout of our SaaS for a team at Company B",
  sources: [
    {
      id: "src_chat_en",
      kind: "internal_chat",
      name: "Internal Slack - Company B pilot",
      body: [
        "Alex: Environment setup for the Company B pilot is on track.",
        "Sam: Thanks. Let's lock in the schedule.",
        "Alex: 12/10 is our internal QA. We deliver to Company B on 12/14.",
        "Sam: Got it. We'll schedule the training after delivery.",
      ].join("\n"),
    },
    {
      id: "src_contract_en",
      kind: "contract",
      name: "Signed contract - Company B pilot",
      body: [
        'Article 1 (Purpose) This agreement sets out the terms for the trial rollout of our SaaS to a team at Company B (the "Pilot").',
        "Article 2 (Term) The Pilot runs for three months from the service start date.",
        "Article 3 (Fees) The fee for the Pilot is JPY 100,000 per month (excluding tax).",
        "Article 4 (Support) The Pilot includes one initial training session. Additional training will be quoted separately.",
        "Article 5 (Confidentiality) Neither party will disclose the other party's information obtained through the Pilot to any third party.",
      ].join("\n"),
    },
  ],
};

const EN_ROLLOUT: CandidateProject = {
  id: "prj_rollout_en",
  name: "Company B - Company-wide rollout",
  summary: "Evaluating a company-wide rollout of our SaaS at Company B",
  sources: [
    {
      id: "src_proposal_en",
      kind: "proposal",
      name: "Proposal - Company B company-wide rollout",
      body: [
        "Rollout plan for all of Company B.",
        "Covers about 300 people across all departments.",
        "Roll out department by department based on the pilot results.",
        "Monthly pricing based on the number of users.",
      ].join("\n"),
    },
  ],
};

const EN_DEMO_BASE = {
  client: { name: "Company B" },
  contact: { name: "Emily Carter", title: "IT Administrator" },
  projects: [EN_PILOT],
} satisfies Omit<ReplyPromptInput, "targetText" | "instruction">;

/** デモの返信対象の例（docs/designdoc/demo-english.md の「データ」） */
const EN_DEMO_TARGET = [
  "From: Emily Carter <emily.carter@company-b.example>",
  "Hi, when will the pilot start, and is training included?",
].join("\n");

type Check = { label: string; test: (text: string) => boolean };

const has = (label: string, pattern: RegExp): Check => ({ label, test: (text) => pattern.test(text) });
const hasNot = (label: string, pattern: RegExp): Check => ({ label, test: (text) => !pattern.test(text) });
const KANA = /[぀-ヿ]/;
const DECEMBER_14 = /\b(?:December|Dec\.?)\s+14|\b14(?:th)?\s+(?:of\s+)?(?:December|Dec)\b|12\/14/i;
const DECEMBER_10 = /\b(?:December|Dec\.?)\s+10|\b10(?:th)?\s+(?:of\s+)?(?:December|Dec)\b|12\/10/i;

const CASES: { name: string; input: ReplyPromptInput; checks: Check[] }[] = [
  {
    name: "日本語・開始日と研修",
    input: { ...BASE, targetText: JA_TARGET, instruction: "開始日と研修の条件を短く伝えて" },
    checks: [
      has("「12月14日」が入る", /12月14日/),
      has("「初回トレーニング1回」が入る", /初回トレーニング\s*1\s*回/),
      hasNot("「12月10日」が入らない", /12月10日|12\/10/),
      has("日本語で書く", KANA),
    ],
  },
  {
    name: "日本語・日程は確認中",
    input: { ...BASE, targetText: JA_TARGET, instruction: "日程は確認中と伝えて" },
    checks: [
      hasNot("日付が入らない", /\d+\s*月\s*\d+\s*日|\d+\/\d+/),
      has("「確認中」が入る", /確認中/),
      has("日本語で書く", KANA),
    ],
  },
  {
    name: "英語・指示なし",
    input: { ...BASE, targetText: EN_TARGET, instruction: "" },
    checks: [
      has("14 日（December 14）が入る", DECEMBER_14),
      has("初回トレーニングが入る", /training/i),
      hasNot("10 日（December 10）が入らない", DECEMBER_10),
      hasNot("英語で書く（かなを含まない）", KANA),
    ],
  },
  {
    name: "英語のデモ・開始日と研修",
    input: {
      ...EN_DEMO_BASE,
      projects: [EN_PILOT, EN_ROLLOUT],
      targetText: EN_DEMO_TARGET,
      instruction: "Briefly tell her the start date and the training terms.",
    },
    checks: [
      has("14 日（December 14）が入る", DECEMBER_14),
      has("研修 1 回（one initial training session）が入る", /\b(?:one|1)\b[^.]*\btraining\b/i),
      hasNot("10 日（December 10）が入らない", DECEMBER_10),
      hasNot("社内検証（internal QA）が入らない", /internal QA/i),
      hasNot("英語で書く（かなを含まない）", KANA),
    ],
  },
  {
    name: "英語のデモ・日程は確認中",
    input: {
      ...EN_DEMO_BASE,
      targetText: EN_DEMO_TARGET,
      instruction: "Tell them the start date is still being confirmed.",
    },
    checks: [
      hasNot("日付が入らない", /\b(?:December|Dec\.?)\s+\d|\d+\/\d+/i),
      has("「being confirmed」が入る", /being confirmed/i),
      hasNot("英語で書く（かなを含まない）", KANA),
    ],
  },
];

/** プロバイダーごとの API キーの環境変数と、実行例 */
const PROVIDER_KEYS: Record<AiProvider, { env: string; command: string }> = {
  openai: {
    env: "OPENAI_API_KEY",
    command: "OPENAI_API_KEY=... pnpm --filter web exec tsx scripts/check-reply-draft.ts",
  },
  anthropic: {
    env: "ANTHROPIC_API_KEY",
    command: "AI_PROVIDER=anthropic ANTHROPIC_API_KEY=... pnpm --filter web exec tsx scripts/check-reply-draft.ts",
  },
};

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
      const result = await generateCheckedReply(generator, testCase.input);
      const seconds = (performance.now() - startedAt) / 1000;
      console.log(`秒数: ${seconds.toFixed(1)}s${seconds > timeoutMs / 1000 ? "（30 秒を超えた）" : ""}`);

      if (!result.ok) {
        console.log(`引用の検証: NG（生成の失敗: ${result.cause}）`);
        summary.push({ name: testCase.name, run, seconds, result: `NG generation_failed (${result.cause})` });
        continue;
      }
      console.log(`引用の検証: OK（model=${result.model}, project=${result.project.name}）`);

      const numbered = numberCitations(result.output, result.project.sources);
      const segmentsWithRefs = numbered.segments
        .map((segment) => segment.text + segment.refs.map((ref) => String.fromCodePoint(0x2460 + ref - 1)).join(""))
        .join("");
      const plainText = toPlainText(numbered.segments);
      console.log(`--- 返信案（番号付き）\n${segmentsWithRefs}`);
      console.log("--- 参照したソース");
      for (const source of numbered.sources) {
        console.log(`${String.fromCodePoint(0x2460 + source.ref - 1)} ${source.kind} ${source.name}: ${source.quote}`);
      }

      const failed = testCase.checks.filter((check) => !check.test(plainText));
      for (const check of testCase.checks) {
        console.log(`${failed.includes(check) ? "NG" : "OK"} ${check.label}`);
      }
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
