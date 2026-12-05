import { z } from "zod";
import { attachmentsInputSchema } from "./attachments/schema";

// 返信案の入力と AI の出力のスキーマ（docs/designdoc/reply-draft.md の「API」「AI」、
// 仮の案件は docs/designdoc/provisional-reply.md の「AI の出力」「型と関数」）。
// 画面のフォームと Server Action で同じものを使う。
// 文字数は書記素ではなく JavaScript の文字列長（UTF-16 のコード単位）で数える。
// zod の `.min()`・`.max()` はコードポイントで数えるので使わず、`.length` で比べる。

/** 返信対象の上限（前後の空白を除いた文字数） */
export const TARGET_TEXT_MAX_LENGTH = 20_000;
/** 返信の指示の上限 */
export const INSTRUCTION_MAX_LENGTH = 500;
/** コピーした文の上限 */
export const COPY_TEXT_MAX_LENGTH = 20_000;
/** 1 回の生成で AI に送る資料の本文の合計の上限。超えたら AI を呼ばない */
export const SOURCES_TOTAL_MAX_LENGTH = 100_000;

export const REPLY_DRAFT_MESSAGES = {
  targetTextRequired: "返信対象を入力してください",
  targetTextTooLong: "返信対象は 20,000 文字までです",
  instructionTooLong: "返信の指示は 500 文字までです",
} as const;

/** 文字列長（`.length`）が `min` 以上 `max` 以下の文字列 */
function stringLength({
  min,
  max,
}: {
  min?: { value: number; message?: string };
  max?: { value: number; message?: string };
}) {
  let schema = z.string();
  if (min) schema = schema.refine((value) => value.length >= min.value, min.message);
  if (max) schema = schema.refine((value) => value.length <= max.value, max.message);
  return schema;
}

/** 仮の案件の画面の文言（docs/designdoc/provisional-reply.md の「画面」） */
export const PROVISIONAL_REPLY_LABELS = {
  noRegisteredProject: "登録済みの案件はありません（仮の案件）",
  provisional: "仮",
  inferred: "推測",
  unknown: "不明",
  known: "分かっていること",
  pending: "確認待ち",
  chooseExistingProject: "既存の案件を選ぶ",
} as const;

/** 仮の案件のとき、返信対象を引用する `citations[].sourceId` */
export const REPLY_TARGET_SOURCE_ID = "reply_target";
/** 仮の案件のとき、返信の指示を引用する `citations[].sourceId` */
export const INSTRUCTION_SOURCE_ID = "instruction";

/** 照合の結果。Prisma の enum ReplyDraftMatchStatus と同じ値 */
export const replyDraftMatchStatusSchema = z.enum(["matched", "provisional"]);
export type ReplyDraftMatchStatus = z.infer<typeof replyDraftMatchStatusSchema>;

/** 返信案で参照したソースの出どころ。Prisma の enum ReplyDraftSourceOrigin と同じ値 */
export const replyDraftSourceOriginSchema = z.enum(["source", "reply_target", "instruction"]);
export type ReplyDraftSourceOrigin = z.infer<typeof replyDraftSourceOriginSchema>;

/** 案件を選び直すときの候補の範囲。`contact` は照合した相手の案件、`organization` は組織のすべての案件 */
export const projectScopeSchema = z.enum(["contact", "organization"]);
export type ProjectScope = z.infer<typeof projectScopeSchema>;

/** 資料の種類。Prisma の enum SourceKind と同じ値 */
export const sourceKindSchema = z.enum(["internal_chat", "contract", "proposal"]);
export type SourceKind = z.infer<typeof sourceKindSchema>;

/** コピーのきっかけ。Prisma の enum ReplyCopyTrigger と同じ値 */
export const replyCopyTriggerSchema = z.enum(["auto", "button"]);
export type ReplyCopyTrigger = z.infer<typeof replyCopyTriggerSchema>;

/** `generateReplyDraft` の入力。`targetText` は前後の空白を除いた値になる */
export const generateReplyDraftInputSchema = z.object({
  targetText: z
    .string()
    .trim()
    .pipe(
      stringLength({
        min: { value: 1, message: REPLY_DRAFT_MESSAGES.targetTextRequired },
        max: { value: TARGET_TEXT_MAX_LENGTH, message: REPLY_DRAFT_MESSAGES.targetTextTooLong },
      }),
    ),
  instruction: stringLength({
    max: { value: INSTRUCTION_MAX_LENGTH, message: REPLY_DRAFT_MESSAGES.instructionTooLong },
  }),
  /** 案件を選び直したときだけ渡す */
  projectId: z.string().min(1).optional(),
  /** `projectId` の範囲。「案件を選び直す」は `contact`（既定）、「既存の案件を選ぶ」は `organization` */
  projectScope: projectScopeSchema.default("contact"),
  /** この返信で追加した参考資料（docs/designdoc/reply-attachments.md の「API」）。省略時は空、0〜5 件 */
  attachments: attachmentsInputSchema,
});
export type GenerateReplyDraftInput = z.input<typeof generateReplyDraftInputSchema>;
export type ParsedGenerateReplyDraftInput = z.output<typeof generateReplyDraftInputSchema>;

/** `recordReplyCopy` の入力 */
export const recordReplyCopyInputSchema = z.object({
  replyDraftId: z.string().min(1),
  text: stringLength({ min: { value: 1 }, max: { value: COPY_TEXT_MAX_LENGTH } }),
  trigger: replyCopyTriggerSchema,
});
export type RecordReplyCopyInput = z.infer<typeof recordReplyCopyInputSchema>;

/**
 * AI の出力（structured outputs の `zodOutputFormat` に渡す）。
 * 値の検証（候補の案件か、引用が資料の部分文字列か など）は `citations.ts` の `validateModelOutput` で行う。
 * structured outputs が扱えない制約（文字数など）はここに書かない。
 */
export const modelOutputSchema = z.object({
  /** 候補の案件から AI が選んだもの。null = どの案件にも当てはまらない（仮の案件） */
  projectId: z.string().nullable(),
  citations: z.array(
    z.object({
      id: z.string(),
      sourceId: z.string(),
      quote: z.string(),
    }),
  ),
  /** 返信案を文（段落の区切りを含む）ごとに */
  segments: z.array(
    z.object({
      text: z.string(),
      citationIds: z.array(z.string()),
    }),
  ),
  /** 仮の案件。`projectId` が null のときだけ */
  provisional: z
    .object({
      /** 例「c0mpiled-15 審査員参加」 */
      projectName: z.string(),
      /** 例「ハッカソンの審査員としての参加」 */
      projectSummary: z.string(),
      /** 分かっていること */
      known: z.array(
        z.object({
          text: z.string(),
          citationIds: z.array(z.string()),
        }),
      ),
      /** 確認待ち */
      pending: z.array(z.string()),
    })
    .nullable(),
  /** 相手が未登録のときだけ、本文から推測した相手。読み取れない項目は null */
  inferredContact: z
    .object({
      clientName: z.string().nullable(),
      contactName: z.string().nullable(),
      contactTitle: z.string().nullable(),
    })
    .nullable(),
});
export type ModelOutput = z.infer<typeof modelOutputSchema>;
