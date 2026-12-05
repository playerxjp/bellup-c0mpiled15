import type { z } from "zod";
import type { FieldErrors } from "./types";

// Prisma と zod のエラーを、利用者に見せる結果に変える（docs/designdoc/registration.md の「重複」「削除」）。
// Prisma のエラーは生成物を import せず、`code` で見分ける（`PrismaClientKnownRequestError` の `code`）。

function prismaErrorCode(error: unknown): string | undefined {
  if (typeof error !== "object" || error === null || !("code" in error)) return undefined;
  return typeof error.code === "string" ? error.code : undefined;
}

/**
 * 一意制約に当たったとき（Prisma の `P2002`）、`field` の欄に `message` を出す `duplicate` の結果を返す。
 * ほかのエラーなら `null`（呼び出し側はそのまま投げる）。
 * 先に `findFirst` で確かめたあと、同時に保存されて一意制約に当たったときに使う。
 */
export function toDuplicateResult<F extends string>(
  error: unknown,
  field: F,
  message: string,
): { ok: false; reason: "duplicate"; fieldErrors: FieldErrors<F> } | null {
  if (prismaErrorCode(error) !== "P2002") return null;
  return { ok: false, reason: "duplicate", fieldErrors: { [field]: message } as FieldErrors<F> };
}

/** 外部キー制約に当たったか（Prisma の `P2003`）。配下が同時に足されて削除できなかったときに使う */
export function isForeignKeyViolation(error: unknown): boolean {
  return prismaErrorCode(error) === "P2003";
}

/** zod の検証の失敗を、欄ごとに最初の理由を 1 つずつ出す `invalid` の結果にする */
export function toInvalidResult<F extends string>(
  error: z.ZodError,
): { ok: false; reason: "invalid"; fieldErrors: FieldErrors<F> } {
  const fieldErrors: Partial<Record<string, string>> = {};
  for (const issue of error.issues) {
    const field = issue.path[0];
    if (typeof field !== "string" || fieldErrors[field] !== undefined) continue;
    fieldErrors[field] = issue.message;
  }
  return { ok: false, reason: "invalid", fieldErrors: fieldErrors as FieldErrors<F> };
}
