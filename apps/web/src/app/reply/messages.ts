import type { SourceKind } from "@/features/reply-draft/schema";
import type { GenerateReplyDraftResult } from "@/features/reply-draft/types";

// 返信画面の文言（docs/designdoc/reply-draft.md の「画面」）。

type FailureReason = Exclude<Extract<GenerateReplyDraftResult, { ok: false }>["reason"], "invalid">;

export const FAILURE_MESSAGES: Record<FailureReason, string> = {
  no_match: "登録済みの案件が見つかりません",
  sources_too_large: "参照する資料が多すぎます",
  generation_failed: "返信案を作れませんでした。もう一度お試しください",
};

export const COPIED_MESSAGE = "返信案をクリップボードにコピーしました";
export const COPY_FAILED_MESSAGE = "クリップボードにコピーできませんでした";

export const SOURCE_KIND_LABELS: Record<SourceKind, string> = {
  internal_chat: "社内チャット",
  contract: "契約書",
  proposal: "提案書",
};

/** 追加した資料からの引用に付ける印（docs/designdoc/reply-attachments.md の「画面」） */
export const ATTACHED_SOURCE_LABEL = "この返信で追加";

/** PDF からの引用のページ。「3 ページ」 */
export function sourcePageLabel(page: number): string {
  return `${page} ページ`;
}

/** ①=1、②=2… ⑳ を超えたら (21) のように書く */
export function refLabel(ref: number): string {
  return ref >= 1 && ref <= 20 ? String.fromCodePoint(0x2460 + ref - 1) : `(${ref})`;
}
