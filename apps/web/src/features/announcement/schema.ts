import { z } from "zod";

export const ANNOUNCEMENT_MAX_LENGTH = 140;

/** 利用者に見せる、投稿できない理由 */
export type AnnouncementInvalidReason = "empty" | "too_long";

/** ブラウザは改行を \r\n で送るため \n にそろえ、前後の空白を取り除く */
export function normalizeAnnouncementBody(text: string): string {
  return text.replace(/\r\n?/g, "\n").trim();
}

/** 文字数をコードポイントで数える。PostgreSQL の varchar(140) と同じ数え方（絵文字 1 つは 1 文字） */
export function countAnnouncementLength(text: string): number {
  return Array.from(text).length;
}

export const announcementBodySchema = z
  .string()
  .transform(normalizeAnnouncementBody)
  .check((ctx) => {
    if (ctx.value.length === 0) {
      ctx.issues.push({ code: "custom", message: "empty" satisfies AnnouncementInvalidReason, input: ctx.value });
    } else if (countAnnouncementLength(ctx.value) > ANNOUNCEMENT_MAX_LENGTH) {
      ctx.issues.push({ code: "custom", message: "too_long" satisfies AnnouncementInvalidReason, input: ctx.value });
    }
  });

export type ParsedAnnouncementBody = { ok: true; body: string } | { ok: false; reason: AnnouncementInvalidReason };

/** 投稿内容を検証する。フォーム以外から送られた文字列でない値は空として扱う */
export function parseAnnouncementBody(input: unknown): ParsedAnnouncementBody {
  const result = announcementBodySchema.safeParse(typeof input === "string" ? input : "");
  if (result.success) return { ok: true, body: result.data };
  return { ok: false, reason: result.error.issues[0]?.message as AnnouncementInvalidReason };
}

export const ANNOUNCEMENT_INVALID_MESSAGES: Record<AnnouncementInvalidReason, string> = {
  empty: "お知らせを入力してください。",
  too_long: `お知らせは ${ANNOUNCEMENT_MAX_LENGTH} 文字以内で入力してください。`,
};
