import { z } from "zod";

// 管理画面の入力（docs/designdoc/admin-console.md の「API」）。画面のフォームと Server Action で同じものを使う。
// 文字列は前後の空白を除いてから、registration と同じく JavaScript の文字列長（UTF-16 のコード単位）で数える。

/** チーム名の上限 */
export const ORGANIZATION_NAME_MAX_LENGTH = 100;
/** 招待を受けてアカウントを作るときの名前の上限 */
export const USER_NAME_MAX_LENGTH = 100;
/** パスワードの下限・上限。Better Auth の既定（minPasswordLength・maxPasswordLength）と同じ */
export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 128;
/** メールアドレスの上限 */
export const EMAIL_MAX_LENGTH = 254;

/** 利用状況の期間（日）。不正・未指定は既定の 30 日 */
export const USAGE_PERIOD_DAYS = [7, 30, 90] as const;
export type UsagePeriodDays = (typeof USAGE_PERIOD_DAYS)[number];
export const DEFAULT_USAGE_PERIOD_DAYS: UsagePeriodDays = 30;

/** 利用者に見せる理由。欄の下やダイアログに表示する */
export const ADMIN_MESSAGES = {
  roleRequired: "役割を選んでください",
  memberRequired: "メンバーを選んでください",
  invitationRequired: "招待を選んでください",
  emailRequired: "メールアドレスを入力してください",
  emailTooLong: "メールアドレスは 254 文字までです",
  emailInvalid: "メールアドレスの形式が正しくありません",
  organizationNameRequired: "チーム名を入力してください",
  organizationNameTooLong: "チーム名は 100 文字までです",
  userNameRequired: "名前を入力してください",
  userNameTooLong: "名前は 100 文字までです",
  passwordTooShort: "パスワードは 8 文字以上にしてください",
  passwordTooLong: "パスワードは 128 文字までです",
} as const;

/** 文字列長（`.length`）が `min` 以上 `max` 以下 */
function lengthBetween(min: number, max: number, messages: { tooShort: string; tooLong: string }) {
  return z
    .string()
    .refine((value) => value.length >= min, messages.tooShort)
    .refine((value) => value.length <= max, messages.tooLong);
}

/** 必須の文字列。前後の空白を除いた値になる */
function requiredText(maxLength: number, messages: { required: string; tooLong: string }) {
  return z
    .string({ error: messages.required })
    .trim()
    .pipe(lengthBetween(1, maxLength, { tooShort: messages.required, tooLong: messages.tooLong }));
}

/** 選んだもの（メンバー・招待）の ID */
function requiredId(message: string) {
  return z.string({ error: message }).trim().min(1, message);
}

/** チームの役割 */
export const memberRoleSchema = z.enum(["owner", "admin", "member"], { error: ADMIN_MESSAGES.roleRequired });
export type MemberRole = z.output<typeof memberRoleSchema>;

export const changeMemberRoleSchema = z.object({
  memberId: requiredId(ADMIN_MESSAGES.memberRequired),
  role: memberRoleSchema,
});
export type ChangeMemberRoleInput = z.output<typeof changeMemberRoleSchema>;

export const removeMemberSchema = z.object({
  memberId: requiredId(ADMIN_MESSAGES.memberRequired),
});
export type RemoveMemberInput = z.output<typeof removeMemberSchema>;

/** 招待のメールアドレス。前後の空白を除いて小文字にそろえる */
const invitationEmailSchema = z
  .string({ error: ADMIN_MESSAGES.emailRequired })
  .transform((value) => value.trim().toLowerCase())
  .superRefine((value, ctx) => {
    if (value === "") {
      ctx.addIssue({ code: "custom", message: ADMIN_MESSAGES.emailRequired });
      return;
    }
    if (value.length > EMAIL_MAX_LENGTH) {
      ctx.addIssue({ code: "custom", message: ADMIN_MESSAGES.emailTooLong });
      return;
    }
    if (!z.email().safeParse(value).success) {
      ctx.addIssue({ code: "custom", message: ADMIN_MESSAGES.emailInvalid });
    }
  });

/** 招待。owner の役割で招待できるのは owner だけ（`src/features/admin/members.ts` の `allowedInviteRoles` で確かめる） */
export const createInvitationSchema = z.object({
  email: invitationEmailSchema,
  role: z.enum(["admin", "member", "owner"], { error: ADMIN_MESSAGES.roleRequired }),
});
export type CreateInvitationInput = z.output<typeof createInvitationSchema>;

export const cancelInvitationSchema = z.object({
  invitationId: requiredId(ADMIN_MESSAGES.invitationRequired),
});
export type CancelInvitationInput = z.output<typeof cancelInvitationSchema>;

export const renameOrganizationSchema = z.object({
  name: requiredText(ORGANIZATION_NAME_MAX_LENGTH, {
    required: ADMIN_MESSAGES.organizationNameRequired,
    tooLong: ADMIN_MESSAGES.organizationNameTooLong,
  }),
});
export type RenameOrganizationInput = z.output<typeof renameOrganizationSchema>;

function isUsagePeriodDays(value: number): value is UsagePeriodDays {
  return (USAGE_PERIOD_DAYS as readonly number[]).includes(value);
}

/**
 * 利用状況の期間。`searchParams` の `days` をそのまま渡す（文字列・配列・未指定）。
 * 7・30・90 以外と未指定は 30 にし、失敗しない
 */
export const usagePeriodSchema = z.object({
  days: z
    .unknown()
    .optional()
    .transform((value): UsagePeriodDays => {
      const raw = Array.isArray(value) ? value[0] : value;
      if (typeof raw !== "string" && typeof raw !== "number") return DEFAULT_USAGE_PERIOD_DAYS;
      if (typeof raw === "string" && !/^\d+$/.test(raw.trim())) return DEFAULT_USAGE_PERIOD_DAYS;
      const days = Number(raw);
      return isUsagePeriodDays(days) ? days : DEFAULT_USAGE_PERIOD_DAYS;
    }),
});
export type UsagePeriod = z.output<typeof usagePeriodSchema>;

/** 招待を受けてアカウントを作る。メールアドレスは招待のものを使うので入力に含めない */
export const acceptInvitationSignUpSchema = z.object({
  name: requiredText(USER_NAME_MAX_LENGTH, {
    required: ADMIN_MESSAGES.userNameRequired,
    tooLong: ADMIN_MESSAGES.userNameTooLong,
  }),
  // パスワードは空白も含めてそのまま使う
  password: lengthBetween(PASSWORD_MIN_LENGTH, PASSWORD_MAX_LENGTH, {
    tooShort: ADMIN_MESSAGES.passwordTooShort,
    tooLong: ADMIN_MESSAGES.passwordTooLong,
  }),
});
export type AcceptInvitationSignUpInput = z.output<typeof acceptInvitationSignUpSchema>;
