import type { prisma } from "@/server/db";

// 管理画面の Server Action と src/features/admin/ の関数の間で使う型（docs/designdoc/admin-console.md の「API」）。

/** DB を使う関数が受け取る Prisma Client。Vitest では偽の DB を渡す */
export type Db = typeof prisma;

/**
 * Server Action が利用者に見せる理由。
 * - `invalid`: 入力が不正
 * - `not_found`: 対象のメンバー・招待がいまの組織に無い
 * - `last_owner`: 最後の owner を外す・owner 以外にする
 * - `owner_only`: owner だけができる操作（owner の役割を変える・owner にする・owner として招待する）
 * - `self`: 自分自身を外す
 * - `already_member`: すでにチームのメンバー
 * - `already_invited`: 同じメールアドレスへの保留中の招待がある
 */
export type AdminFailureReason =
  | "invalid"
  | "not_found"
  | "last_owner"
  | "owner_only"
  | "self"
  | "already_member"
  | "already_invited";

/** 規則の判定の結果。画面のボタンの出し分けにも使う */
export type AdminDecision = { ok: true } | { ok: false; reason: AdminFailureReason };
