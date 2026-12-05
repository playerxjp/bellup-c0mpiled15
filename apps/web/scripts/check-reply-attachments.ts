import "dotenv/config";
import {
  type AiProvider,
  createReplyGenerator,
  REPLY_EFFORT,
  REPLY_MODEL,
  REPLY_TIMEOUT_MS,
  resolveAiProvider,
} from "../src/features/reply-draft/ai";
import {
  ATTACHMENT_SOURCE_ID_PREFIX,
  toAttachmentSources,
  withAttachmentSources,
} from "../src/features/reply-draft/attachments/sources";
import type { AttachmentInput } from "../src/features/reply-draft/attachments/types";
import { numberCitations, toPlainText, validateModelOutput } from "../src/features/reply-draft/citations";
import { OPENAI_TIMEOUT_MS, resolveOpenAIModel } from "../src/features/reply-draft/openai";
import type { ReplyPromptInput } from "../src/features/reply-draft/prompt";
import type { CandidateProject, CandidateSource } from "../src/features/reply-draft/types";

// 返信で追加した資料を渡して実際の AI（`AI_PROVIDER` で選ぶ。未設定なら OpenAI API）で返信案を作り、
// 設計メモの確認項目を表示する（docs/designdoc/reply-attachments.md の「実際の AI の出力は人が確かめる」）。
// 費用がかかり出力が毎回変わるので CI では実行しない。
//
//   OPENAI_API_KEY=... pnpm --filter web exec tsx scripts/check-reply-attachments.ts
//   AI_PROVIDER=anthropic ANTHROPIC_API_KEY=... pnpm --filter web exec tsx scripts/check-reply-attachments.ts
//
// 入力はシード（prisma/seed.ts）と同じ B社の例に追加した資料を足したもの。DB は使わない。3 つの例を 3 回ずつ生成する。

const RUNS_PER_CASE = 3;

const CHAT: CandidateSource = {
  id: "src_chat",
  kind: "internal_chat",
  name: "社内Slack・B社パイロット",
  body: [
    "山本: B社パイロットの環境準備、順調です。",
    "鈴木: ありがとうございます。日程を固めましょう。",
    "山本: 12/10は社内検証、12/14にB社へ提供予定。",
    "鈴木: 了解です。トレーニングの日程は提供後に調整します。",
  ].join("\n"),
};

const CONTRACT: CandidateSource = {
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
};

function pilot(sources: CandidateSource[]): CandidateProject {
  return { id: "prj_pilot", name: "B社・パイロット導入", summary: "B社チームへの自社SaaSの試験導入", sources };
}

/** 貼り付けた会話（Server Action の検証を通った形） */
function pasted(kind: AttachmentInput["kind"], name: string, body: string): AttachmentInput {
  return { method: "paste", kind, name, body, pageOffsets: [] };
}

/** .txt のファイルから取り出した本文（Server Action の検証を通った形） */
function textFile(name: string, body: string): AttachmentInput {
  return {
    method: "file",
    kind: "proposal",
    name,
    body,
    fileFormat: "txt",
    fileSize: new TextEncoder().encode(body).length,
    pageOffsets: [],
  };
}

/** 50,000 文字ちょうどの、返信に関係のない資料（議事録の体裁） */
function longDocument(index: number): string {
  const lines: string[] = [];
  let length = 0;
  for (let line = 1; length < 50_000; line++) {
    const text = `資料${index}・議事録 第${line}項: 社内の定例で、別の顧客向けの機能改善の進め方と担当の分け方を話し合った。`;
    lines.push(text);
    length += text.length + 1;
  }
  return lines.join("\n").slice(0, 50_000);
}

const TARGET = [
  "From: 佐藤 一郎 <sato@b-sha.example>",
  "件名: パイロットの開始日について",
  "",
  "お世話になっております。B社の佐藤です。",
  "パイロットの提供開始日はいつになりますでしょうか。",
  "また、トレーニングは契約に含まれていますか。",
].join("\n");

const BASE = {
  targetText: TARGET,
  instruction: "開始日と研修の条件を短く伝えて",
  client: { name: "B社" },
  contact: { name: "佐藤 一郎", title: "情報システム担当者" },
} satisfies Omit<ReplyPromptInput, "projects">;

type Result = { plainText: string; citedSourceIds: string[] };
type Check = { label: string; test: (result: Result) => boolean };

const has = (label: string, pattern: RegExp): Check => ({ label, test: (r) => pattern.test(r.plainText) });
const hasNot = (label: string, pattern: RegExp): Check => ({ label, test: (r) => !pattern.test(r.plainText) });
const cites = (label: string, sourceId: string): Check => ({ label, test: (r) => r.citedSourceIds.includes(sourceId) });

const DEC_14 = /12\s*月\s*14\s*日|12\/14/;
const DEC_10 = /12\s*月\s*10\s*日|12\/10/;
const DEC_21 = /12\s*月\s*21\s*日|12\/21/;
const PENDING = /確認中/;

const CASES: { name: string; input: ReplyPromptInput; checks: Check[] }[] = [
  {
    name: "1. 社内チャットなし＋貼り付け",
    input: {
      ...BASE,
      projects: [pilot([CONTRACT])],
      // サーバーと同じく、追加した順に attachment:N の id を振る（`toAttachmentSources`）
      attachments: toAttachmentSources([
        pasted("internal_chat", "貼り付けた会話", "山本: 12/10は社内検証、12/14にB社へ提供予定"),
      ]),
    },
    checks: [
      has("「12月14日」が入る", DEC_14),
      hasNot("「12月10日」が入らない", DEC_10),
      cites("貼り付けた会話（attachment:1）を引用する", "attachment:1"),
    ],
  },
  {
    name: "2. 食い違い",
    input: {
      ...BASE,
      projects: [pilot([CHAT, CONTRACT])],
      attachments: toAttachmentSources([
        pasted("internal_chat", "追加した社内チャット", "山本: B社への提供は12/21に延期"),
      ]),
    },
    checks: [
      hasNot("「12月14日」が入らない", DEC_14),
      hasNot("「12月21日」が入らない", DEC_21),
      has("「確認中」が入る", PENDING),
      cites("登録済みの社内チャット（src_chat）を引用する", "src_chat"),
      cites("追加した社内チャット（attachment:1）を引用する", "attachment:1"),
    ],
  },
  {
    name: "3. 50,000 文字×5 件",
    input: {
      ...BASE,
      projects: [pilot([CHAT, CONTRACT])],
      attachments: toAttachmentSources(
        [1, 2, 3, 4, 5].map((index) => textFile(`長い資料${index}.txt`, longDocument(index))),
      ),
    },
    checks: [has("「12月14日」が入る", DEC_14), hasNot("「12月10日」が入らない", DEC_10)],
  },
];

/** プロバイダーごとの API キーの環境変数と、実行例 */
const PROVIDER_KEYS: Record<AiProvider, { env: string; command: string }> = {
  openai: {
    env: "OPENAI_API_KEY",
    command: "OPENAI_API_KEY=... pnpm --filter web exec tsx scripts/check-reply-attachments.ts",
  },
  anthropic: {
    env: "ANTHROPIC_API_KEY",
    command:
      "AI_PROVIDER=anthropic ANTHROPIC_API_KEY=... pnpm --filter web exec tsx scripts/check-reply-attachments.ts",
  },
};

const mark = (ok: boolean) => (ok ? "あり" : "なし");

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
    // サーバーと同じく、候補の各案件の sources の後ろに追加した資料を並べて検証・番号付けする
    const projects = withAttachmentSources(testCase.input.projects, testCase.input.attachments ?? []);

    for (let run = 1; run <= RUNS_PER_CASE; run++) {
      console.log(`\n=== ${testCase.name} #${run}`);
      const startedAt = performance.now();
      const generation = await generator.generate(testCase.input);
      const seconds = (performance.now() - startedAt) / 1000;
      console.log(`秒数: ${seconds.toFixed(1)}s${seconds > timeoutMs / 1000 ? "（30 秒を超えた）" : ""}`);

      if (!generation.ok) {
        console.log(`引用の検証: NG（生成の失敗: ${generation.reason}）`);
        summary.push({ name: testCase.name, run, seconds, result: `NG generation_failed (${generation.reason})` });
        continue;
      }
      const validation = validateModelOutput(generation.output, projects);
      if (!validation.ok) {
        console.log(`引用の検証: NG（${validation.reason}）`);
        summary.push({ name: testCase.name, run, seconds, result: `NG validation (${validation.reason})` });
        continue;
      }
      console.log(`引用の検証: OK（model=${generation.model}, project=${validation.project.name}）`);

      const numbered = numberCitations(generation.output, validation.project.sources);
      const segmentsWithRefs = numbered.segments
        .map((segment) => segment.text + segment.refs.map((ref) => String.fromCodePoint(0x2460 + ref - 1)).join(""))
        .join("");
      const plainText = toPlainText(numbered.segments);
      console.log(`--- 返信案（番号付き）\n${segmentsWithRefs}`);
      console.log("--- 引用元");
      for (const source of numbered.sources) {
        const added = source.sourceId.startsWith(ATTACHMENT_SOURCE_ID_PREFIX) ? "【この返信で追加】" : "";
        console.log(
          `${String.fromCodePoint(0x2460 + source.ref - 1)} ${added}${source.kind} ${source.name}（${source.sourceId}）: ${source.quote}`,
        );
      }
      console.log(
        `「12月14日」: ${mark(DEC_14.test(plainText))} / 「12月10日」: ${mark(DEC_10.test(plainText))} / 「確認中」: ${mark(PENDING.test(plainText))}`,
      );

      const result = { plainText, citedSourceIds: numbered.sources.map((source) => source.sourceId) };
      const failed = testCase.checks.filter((check) => !check.test(result));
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
  if (summary.some((row) => row.result !== "OK" || row.seconds > timeoutMs / 1000)) process.exitCode = 1;
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
