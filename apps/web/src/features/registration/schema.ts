import { z } from "zod";
import { sourceKindSchema } from "../reply-draft/schema";

// クライアント・相手・案件・資料の作成・編集の入力（docs/designdoc/registration.md の「入力の検証」）。
// 画面のフォームと Server Action で同じものを使う。
// 文字列は前後の空白を除いてから、reply-draft と同じく JavaScript の文字列長（UTF-16 のコード単位）で数える。
// zod の `.min()`・`.max()` はコードポイントで数えるので使わず、`.length` で比べる。

/** クライアント・相手・案件・資料の名前の上限 */
export const NAME_MAX_LENGTH = 100;
/** 相手の立場の上限 */
export const TITLE_MAX_LENGTH = 100;
/** 相手のメールアドレスの上限 */
export const EMAIL_MAX_LENGTH = 254;
/** 案件の概要の上限 */
export const SUMMARY_MAX_LENGTH = 1_000;
/** 資料の本文の上限 */
export const SOURCE_BODY_MAX_LENGTH = 20_000;
/** 1 案件あたりの資料の件数の上限 */
export const PROJECT_SOURCES_MAX_COUNT = 20;
/** 1 案件あたりの資料の本文の合計の上限。reply-draft の `SOURCES_TOTAL_MAX_LENGTH` と同じ値 */
export const PROJECT_SOURCES_TOTAL_MAX_LENGTH = 100_000;

/** 利用者に見せる理由。欄の下やダイアログに表示する */
export const REGISTRATION_MESSAGES = {
  clientNameRequired: "クライアントの名前を入力してください",
  clientNameTooLong: "クライアントの名前は 100 文字までです",
  contactNameRequired: "相手の名前を入力してください",
  contactNameTooLong: "相手の名前は 100 文字までです",
  titleTooLong: "立場は 100 文字までです",
  emailTooLong: "メールアドレスは 254 文字までです",
  emailInvalid: "メールアドレスの形式が正しくありません",
  clientRequired: "クライアントを選んでください",
  projectNameRequired: "案件の名前を入力してください",
  projectNameTooLong: "案件の名前は 100 文字までです",
  summaryTooLong: "概要は 1,000 文字までです",
  projectContactsRequired: "相手を 1 人以上選んでください",
  projectContactsOtherClient: "選んだクライアントの相手を選んでください",
  sourceKindRequired: "種類を選んでください",
  sourceNameRequired: "資料の名前を入力してください",
  sourceNameTooLong: "資料の名前は 100 文字までです",
  sourceBodyRequired: "本文を入力してください",
  sourceBodyTooLong: "本文は 20,000 文字までです",

  // 重複（「重複」）
  duplicateContactEmail: "このメールアドレスの相手は登録済みです",
  duplicateClientName: "この名前のクライアントは登録済みです",
  duplicateProjectName: "このクライアントに同じ名前の案件があります",
  duplicateSourceName: "この案件に同じ名前の資料があります",

  // つながりの決まり
  contactInProjects: "案件に入っている相手のクライアントは変えられません。先に案件から外してください",

  // 1 案件あたりの資料の上限
  projectSourcesTooMany: "1 つの案件に登録できる資料は 20 件までです",
  projectSourcesTooLong: (totalLength: number) =>
    `1 つの案件の資料の本文は合計 100,000 文字までです（いま ${totalLength.toLocaleString("en-US")} 文字）`,

  // 削除
  clientHasChildren: (counts: { contactCount: number; projectCount: number }) =>
    `先に相手と案件を削除してください（相手 ${counts.contactCount} 人、案件 ${counts.projectCount} 件）`,
  projectHasSources: "先に資料を削除してください",
  lastContactOfProject: (projectNames: string[]) =>
    `この相手しかいない案件があります（${projectNames.join("、")}）。先に案件の相手を変えるか、案件を削除してください`,
  deleteConfirm: (name: string) =>
    `${name} を削除しますか。削除すると、以後の照合と返信案の根拠に使われなくなります。過去の返信案の記録は変わりません。`,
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

/** 必須の文字列。前後の空白を除いた値になる */
function requiredText(maxLength: number, messages: { required: string; tooLong: string }) {
  return z
    .string({ error: messages.required })
    .trim()
    .pipe(
      stringLength({
        min: { value: 1, message: messages.required },
        max: { value: maxLength, message: messages.tooLong },
      }),
    );
}

/** 任意の文字列。前後の空白を除いた値になり、未入力（`null`・`undefined`）は空文字として扱う */
function optionalText(maxLength: number, tooLong: string) {
  return z
    .string()
    .nullish()
    .transform((value) => (value ?? "").trim())
    .pipe(stringLength({ max: { value: maxLength, message: tooLong } }));
}

/** 選んだもの（クライアントなど）の ID。空なら `message` */
function requiredId(message: string) {
  return z
    .string({ error: message })
    .trim()
    .pipe(stringLength({ min: { value: 1, message } }));
}

/** メールアドレス。前後の空白を除いて小文字にそろえ、空なら `null` */
const emailSchema = z
  .string()
  .nullish()
  .transform((value) => (value ?? "").trim().toLowerCase())
  .superRefine((value, ctx) => {
    if (value === "") return;
    if (value.length > EMAIL_MAX_LENGTH) {
      ctx.addIssue({ code: "custom", message: REGISTRATION_MESSAGES.emailTooLong });
      return;
    }
    if (!z.email().safeParse(value).success) {
      ctx.addIssue({ code: "custom", message: REGISTRATION_MESSAGES.emailInvalid });
    }
  })
  .transform((value) => (value === "" ? null : value));

export const clientInputSchema = z.object({
  name: requiredText(NAME_MAX_LENGTH, {
    required: REGISTRATION_MESSAGES.clientNameRequired,
    tooLong: REGISTRATION_MESSAGES.clientNameTooLong,
  }),
});
export type ClientFormInput = z.input<typeof clientInputSchema>;
export type ClientInput = z.output<typeof clientInputSchema>;

export const contactInputSchema = z.object({
  clientId: requiredId(REGISTRATION_MESSAGES.clientRequired),
  name: requiredText(NAME_MAX_LENGTH, {
    required: REGISTRATION_MESSAGES.contactNameRequired,
    tooLong: REGISTRATION_MESSAGES.contactNameTooLong,
  }),
  /** 空なら `null` */
  title: optionalText(TITLE_MAX_LENGTH, REGISTRATION_MESSAGES.titleTooLong).transform((value) =>
    value === "" ? null : value,
  ),
  /** 小文字にそろえる。空なら `null` */
  email: emailSchema,
});
export type ContactFormInput = z.input<typeof contactInputSchema>;
export type ContactInput = z.output<typeof contactInputSchema>;

export const projectInputSchema = z.object({
  clientId: requiredId(REGISTRATION_MESSAGES.clientRequired),
  name: requiredText(NAME_MAX_LENGTH, {
    required: REGISTRATION_MESSAGES.projectNameRequired,
    tooLong: REGISTRATION_MESSAGES.projectNameTooLong,
  }),
  /** 空なら空文字（列は NOT NULL） */
  summary: optionalText(SUMMARY_MAX_LENGTH, REGISTRATION_MESSAGES.summaryTooLong),
  /** 重ねて選んだものは 1 つにまとめる。選んだクライアントの相手かどうかは `checkProjectContacts` で確かめる */
  contactIds: z
    .array(
      z
        .string()
        .trim()
        .pipe(stringLength({ min: { value: 1 } })),
      {
        error: REGISTRATION_MESSAGES.projectContactsRequired,
      },
    )
    .transform((ids) => [...new Set(ids)])
    .refine((ids) => ids.length >= 1, REGISTRATION_MESSAGES.projectContactsRequired),
});
export type ProjectFormInput = z.input<typeof projectInputSchema>;
export type ProjectInput = z.output<typeof projectInputSchema>;

/** 資料の入力。案件は作成のときだけ `createSource` の引数で渡す（登録した後で別の案件に移せない） */
export const sourceInputSchema = z.object({
  kind: z.enum(sourceKindSchema.options, { error: REGISTRATION_MESSAGES.sourceKindRequired }),
  name: requiredText(NAME_MAX_LENGTH, {
    required: REGISTRATION_MESSAGES.sourceNameRequired,
    tooLong: REGISTRATION_MESSAGES.sourceNameTooLong,
  }),
  body: requiredText(SOURCE_BODY_MAX_LENGTH, {
    required: REGISTRATION_MESSAGES.sourceBodyRequired,
    tooLong: REGISTRATION_MESSAGES.sourceBodyTooLong,
  }),
});
export type SourceFormInput = z.input<typeof sourceInputSchema>;
export type SourceInput = z.output<typeof sourceInputSchema>;

export type ClientField = keyof ClientInput;
export type ContactField = keyof ContactInput;
export type ProjectField = keyof ProjectInput;
export type SourceField = keyof SourceInput;
