// biome-ignore-all lint/correctness/noUnusedFunctionParameters: シグネチャだけを決めた段階。実装するときにこの行を消す
import type { SourceInput } from "./schema";
import type { Actor, Db, SourceDeleteResult, SourceDetail, SourceMutationResult } from "./types";

// 資料の詳細・作成・編集・削除（docs/designdoc/registration.md の「API」「1 案件あたりの資料の上限」）。実装は #49。
// どの関数も `organizationId` で絞り、他の組織のものは見つからないものとして扱う。

/** 見つからなければ（他の組織のものを含む）`null` */
export async function getSource(db: Db, organizationId: string, id: string): Promise<SourceDetail | null> {
  throw new Error("not implemented");
}

/**
 * `projectId` が同じ組織になければ `not_found`。同じ案件の同じ名前は `duplicate`（`name`）、
 * 件数か本文の合計の上限を超えれば `project_source_limit`（`body`）
 */
export async function createSource(
  db: Db,
  actor: Actor,
  projectId: string,
  input: SourceInput,
): Promise<SourceMutationResult> {
  throw new Error("not implemented");
}

/** 案件は変えない。上限は自分の古い本文を除いて確かめる。`createdById` は変えない */
export async function updateSource(
  db: Db,
  actor: Actor,
  id: string,
  input: SourceInput,
): Promise<SourceMutationResult> {
  throw new Error("not implemented");
}

export async function deleteSource(db: Db, organizationId: string, id: string): Promise<SourceDeleteResult> {
  throw new Error("not implemented");
}

export type ProjectSourceLimitInput = {
  /** 案件のいまの資料の件数（編集では自分を含む） */
  count: number;
  /** 案件のいまの資料の本文の合計（編集では自分の古い本文を含む） */
  totalLength: number;
  /** 保存しようとしている本文 */
  body: string;
  /** 編集で置き換える自分の古い本文の文字数。作成では省く */
  replacingLength?: number;
};

/** `totalLength` は保存した後の本文の合計（「いま ◯ 文字」に使う） */
export type ProjectSourceLimitCheck =
  | { ok: true }
  | { ok: false; reason: "count" }
  | { ok: false; reason: "total_length"; totalLength: number };

/** 1 案件あたりの資料の件数と本文の合計を確かめる（純粋な関数） */
export function checkProjectSourceLimit(input: ProjectSourceLimitInput): ProjectSourceLimitCheck {
  throw new Error("not implemented");
}
