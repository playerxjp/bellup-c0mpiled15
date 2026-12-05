import { describe, expect, it } from "vitest";
import type { z } from "zod";
import {
  clientInputSchema,
  contactInputSchema,
  EMAIL_MAX_LENGTH,
  NAME_MAX_LENGTH,
  projectInputSchema,
  REGISTRATION_MESSAGES,
  SOURCE_BODY_MAX_LENGTH,
  SUMMARY_MAX_LENGTH,
  sourceInputSchema,
  TITLE_MAX_LENGTH,
} from "./schema";

/** `field` の欄のメッセージ（通れば空） */
function messagesOf(schema: z.ZodType, input: unknown, field: string): string[] {
  const result = schema.safeParse(input);
  if (result.success) return [];
  return result.error.issues.filter((issue) => issue.path[0] === field).map((issue) => issue.message);
}

const contact = { clientId: "client-1", name: "佐藤", title: "", email: "" };
const project = { clientId: "client-1", name: "B社 基幹刷新", summary: "", contactIds: ["contact-1"] };
const source = { kind: "contract", name: "契約書", body: "本文" };

// 名前の境界は 4 種類で同じ
const nameCases = [
  {
    label: "クライアント",
    schema: clientInputSchema,
    base: {},
    required: REGISTRATION_MESSAGES.clientNameRequired,
    tooLong: REGISTRATION_MESSAGES.clientNameTooLong,
  },
  {
    label: "相手",
    schema: contactInputSchema,
    base: contact,
    required: REGISTRATION_MESSAGES.contactNameRequired,
    tooLong: REGISTRATION_MESSAGES.contactNameTooLong,
  },
  {
    label: "案件",
    schema: projectInputSchema,
    base: project,
    required: REGISTRATION_MESSAGES.projectNameRequired,
    tooLong: REGISTRATION_MESSAGES.projectNameTooLong,
  },
  {
    label: "資料",
    schema: sourceInputSchema,
    base: source,
    required: REGISTRATION_MESSAGES.sourceNameRequired,
    tooLong: REGISTRATION_MESSAGES.sourceNameTooLong,
  },
] as const;

describe.each(nameCases)("$label の名前", ({ schema, base, required, tooLong }) => {
  const parse = (name: unknown) => (schema as z.ZodType).safeParse({ ...base, name });

  it("0 文字は不可", () => {
    expect(messagesOf(schema, { ...base, name: "" }, "name")).toEqual([required]);
  });

  it("空白だけは不可", () => {
    expect(messagesOf(schema, { ...base, name: " \n\t　" }, "name")).toEqual([required]);
  });

  it("未入力は不可", () => {
    expect(messagesOf(schema, { ...base, name: undefined }, "name")).toEqual([required]);
  });

  it("1 文字は可", () => {
    expect(parse("a").success).toBe(true);
  });

  it("100 文字は可", () => {
    expect(parse("あ".repeat(NAME_MAX_LENGTH)).success).toBe(true);
  });

  it("101 文字は不可", () => {
    expect(messagesOf(schema, { ...base, name: "あ".repeat(NAME_MAX_LENGTH + 1) }, "name")).toEqual([tooLong]);
  });

  it("前後の空白を除いて数え、除いた値を返す", () => {
    const result = (schema as z.ZodType<{ name: string }>).parse({
      ...base,
      name: ` ${"あ".repeat(NAME_MAX_LENGTH)}\n`,
    });
    expect(result.name).toBe("あ".repeat(NAME_MAX_LENGTH));
  });

  it("文字数は書記素ではなく文字列長で数える", () => {
    // 絵文字 1 つは文字列長 2（コードポイントでは 1）
    const fits = "😀".repeat(NAME_MAX_LENGTH / 2);
    expect(parse(fits).success).toBe(true);
    expect(messagesOf(schema, { ...base, name: `${fits}a` }, "name")).toEqual([tooLong]);
  });
});

describe("相手の立場", () => {
  it("0 文字は可で、null になる", () => {
    expect(contactInputSchema.parse({ ...contact, title: "" }).title).toBeNull();
    expect(contactInputSchema.parse({ ...contact, title: "  " }).title).toBeNull();
    expect(contactInputSchema.parse({ ...contact, title: undefined }).title).toBeNull();
    expect(contactInputSchema.parse({ ...contact, title: null }).title).toBeNull();
  });

  it("100 文字は可", () => {
    const title = "あ".repeat(TITLE_MAX_LENGTH);
    expect(contactInputSchema.parse({ ...contact, title: ` ${title} ` }).title).toBe(title);
  });

  it("101 文字は不可", () => {
    expect(messagesOf(contactInputSchema, { ...contact, title: "あ".repeat(TITLE_MAX_LENGTH + 1) }, "title")).toEqual([
      REGISTRATION_MESSAGES.titleTooLong,
    ]);
  });
});

/** 文字列長が `length` のメールアドレス */
function emailOfLength(length: number) {
  const domain = "example.com";
  return `${"a".repeat(length - domain.length - 1)}@${domain}`;
}

describe("相手のメールアドレス", () => {
  it("空は可で、null になる", () => {
    expect(contactInputSchema.parse({ ...contact, email: "" }).email).toBeNull();
    expect(contactInputSchema.parse({ ...contact, email: " " }).email).toBeNull();
    expect(contactInputSchema.parse({ ...contact, email: undefined }).email).toBeNull();
    expect(contactInputSchema.parse({ ...contact, email: null }).email).toBeNull();
  });

  it.each(["sato", "sato@", "@example.com", "sato@example", "sato example@example.com"])(
    "%s は形式が違うので不可",
    (email) => {
      expect(messagesOf(contactInputSchema, { ...contact, email }, "email")).toEqual([
        REGISTRATION_MESSAGES.emailInvalid,
      ]);
    },
  );

  it("254 文字は可", () => {
    const email = emailOfLength(EMAIL_MAX_LENGTH);
    expect(email).toHaveLength(254);
    expect(contactInputSchema.parse({ ...contact, email }).email).toBe(email);
  });

  it("255 文字は不可", () => {
    const email = emailOfLength(EMAIL_MAX_LENGTH + 1);
    expect(email).toHaveLength(255);
    expect(messagesOf(contactInputSchema, { ...contact, email }, "email")).toEqual([
      REGISTRATION_MESSAGES.emailTooLong,
    ]);
  });

  it("大文字は小文字にそろい、前後の空白を除く", () => {
    expect(contactInputSchema.parse({ ...contact, email: " Sato@Example.COM\n" }).email).toBe("sato@example.com");
  });
});

describe("相手のクライアント", () => {
  it("空は「クライアントを選んでください」", () => {
    expect(messagesOf(contactInputSchema, { ...contact, clientId: "" }, "clientId")).toEqual([
      REGISTRATION_MESSAGES.clientRequired,
    ]);
    expect(messagesOf(contactInputSchema, { ...contact, clientId: undefined }, "clientId")).toEqual([
      REGISTRATION_MESSAGES.clientRequired,
    ]);
  });
});

describe("案件の概要", () => {
  it("0 文字は可で、空文字になる", () => {
    expect(projectInputSchema.parse({ ...project, summary: "" }).summary).toBe("");
    expect(projectInputSchema.parse({ ...project, summary: " \n" }).summary).toBe("");
    expect(projectInputSchema.parse({ ...project, summary: undefined }).summary).toBe("");
  });

  it("1,000 文字は可", () => {
    const summary = "あ".repeat(SUMMARY_MAX_LENGTH);
    expect(projectInputSchema.parse({ ...project, summary }).summary).toBe(summary);
  });

  it("1,001 文字は不可", () => {
    expect(
      messagesOf(projectInputSchema, { ...project, summary: "あ".repeat(SUMMARY_MAX_LENGTH + 1) }, "summary"),
    ).toEqual([REGISTRATION_MESSAGES.summaryTooLong]);
  });
});

describe("案件の相手", () => {
  it("0 人は不可", () => {
    expect(messagesOf(projectInputSchema, { ...project, contactIds: [] }, "contactIds")).toEqual([
      REGISTRATION_MESSAGES.projectContactsRequired,
    ]);
    expect(messagesOf(projectInputSchema, { ...project, contactIds: undefined }, "contactIds")).toEqual([
      REGISTRATION_MESSAGES.projectContactsRequired,
    ]);
  });

  it("1 人は可", () => {
    expect(projectInputSchema.parse({ ...project, contactIds: ["contact-1"] }).contactIds).toEqual(["contact-1"]);
  });

  it("重ねて選んだものは 1 つにまとめる", () => {
    expect(projectInputSchema.parse({ ...project, contactIds: ["c-1", "c-2", "c-1"] }).contactIds).toEqual([
      "c-1",
      "c-2",
    ]);
  });

  it("案件のクライアントは必須", () => {
    expect(messagesOf(projectInputSchema, { ...project, clientId: "" }, "clientId")).toEqual([
      REGISTRATION_MESSAGES.clientRequired,
    ]);
  });
});

describe("資料の種類", () => {
  it.each(["internal_chat", "contract", "proposal"])("%s は可", (kind) => {
    expect(sourceInputSchema.parse({ ...source, kind }).kind).toBe(kind);
  });

  it.each(["", "email", undefined])("%s は不可", (kind) => {
    expect(messagesOf(sourceInputSchema, { ...source, kind }, "kind")).toEqual([
      REGISTRATION_MESSAGES.sourceKindRequired,
    ]);
  });
});

describe("資料の本文", () => {
  it("0 文字は不可", () => {
    expect(messagesOf(sourceInputSchema, { ...source, body: "" }, "body")).toEqual([
      REGISTRATION_MESSAGES.sourceBodyRequired,
    ]);
    expect(messagesOf(sourceInputSchema, { ...source, body: "\n \n" }, "body")).toEqual([
      REGISTRATION_MESSAGES.sourceBodyRequired,
    ]);
  });

  it("1 文字は可", () => {
    expect(sourceInputSchema.parse({ ...source, body: "a" }).body).toBe("a");
  });

  it("20,000 文字は可", () => {
    const body = "あ".repeat(SOURCE_BODY_MAX_LENGTH);
    expect(sourceInputSchema.parse({ ...source, body: `\n${body}\n` }).body).toBe(body);
  });

  it("20,001 文字は不可", () => {
    expect(messagesOf(sourceInputSchema, { ...source, body: "あ".repeat(SOURCE_BODY_MAX_LENGTH + 1) }, "body")).toEqual(
      [REGISTRATION_MESSAGES.sourceBodyTooLong],
    );
  });

  it("本文の途中の改行は残す", () => {
    expect(sourceInputSchema.parse({ ...source, body: "1 行目\n\n2 行目" }).body).toBe("1 行目\n\n2 行目");
  });
});

describe("REGISTRATION_MESSAGES の差し込み", () => {
  it("資料の本文の合計は 3 桁ごとに区切る", () => {
    expect(REGISTRATION_MESSAGES.projectSourcesTooLong(100_001)).toBe(
      "1 つの案件の資料の本文は合計 100,000 文字までです（いま 100,001 文字）",
    );
  });

  it("配下があるクライアントは件数を添える", () => {
    expect(REGISTRATION_MESSAGES.clientHasChildren({ contactCount: 2, projectCount: 1 })).toBe(
      "先に相手と案件を削除してください（相手 2 人、案件 1 件）",
    );
  });

  it("この相手しかいない案件は案件名を並べる", () => {
    expect(REGISTRATION_MESSAGES.lastContactOfProject(["A 案件", "B 案件"])).toBe(
      "この相手しかいない案件があります（A 案件、B 案件）。先に案件の相手を変えるか、案件を削除してください",
    );
  });
});
