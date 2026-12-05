import { describe, expect, it } from "vitest";
import { isForeignKeyViolation, toDuplicateResult, toInvalidResult } from "./errors";
import { clientInputSchema, contactInputSchema, REGISTRATION_MESSAGES } from "./schema";

/** Prisma の `PrismaClientKnownRequestError` と同じく `code` を持つエラー */
function prismaError(code: string) {
  return Object.assign(new Error(`prisma ${code}`), { code });
}

describe("toDuplicateResult", () => {
  it("P2002 は欄ごとの duplicate になる", () => {
    expect(toDuplicateResult(prismaError("P2002"), "email", REGISTRATION_MESSAGES.duplicateContactEmail)).toEqual({
      ok: false,
      reason: "duplicate",
      fieldErrors: { email: "このメールアドレスの相手は登録済みです" },
    });
  });

  it.each([
    ["P2003", prismaError("P2003")],
    ["P2034", prismaError("P2034")],
    ["code のない Error", new Error("boom")],
    ["数値の code", Object.assign(new Error("x"), { code: 2002 })],
    ["null", null],
    ["文字列", "P2002"],
  ])("%s は null（呼び出し側がそのまま投げる）", (_label, error) => {
    expect(toDuplicateResult(error, "name", REGISTRATION_MESSAGES.duplicateClientName)).toBeNull();
  });
});

describe("isForeignKeyViolation", () => {
  it("P2003 は true", () => {
    expect(isForeignKeyViolation(prismaError("P2003"))).toBe(true);
  });

  it.each([prismaError("P2002"), new Error("boom"), undefined, { code: "P2025" }])("%s は false", (error) => {
    expect(isForeignKeyViolation(error)).toBe(false);
  });
});

describe("toInvalidResult", () => {
  it("欄ごとに最初の理由を 1 つ出す", () => {
    const result = contactInputSchema.safeParse({ clientId: "", name: "", title: "", email: "x" });
    if (result.success) throw new Error("expected failure");
    expect(toInvalidResult(result.error)).toEqual({
      ok: false,
      reason: "invalid",
      fieldErrors: {
        clientId: REGISTRATION_MESSAGES.clientRequired,
        name: REGISTRATION_MESSAGES.contactNameRequired,
        email: REGISTRATION_MESSAGES.emailInvalid,
      },
    });
  });

  it("欄に属さない理由は出さない", () => {
    const result = clientInputSchema.safeParse("not an object");
    if (result.success) throw new Error("expected failure");
    expect(toInvalidResult(result.error)).toEqual({ ok: false, reason: "invalid", fieldErrors: {} });
  });
});
