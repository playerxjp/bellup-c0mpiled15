// biome-ignore-all lint/correctness/noUnusedFunctionParameters: シグネチャだけを決めた段階。実装するときにこの行を消す
import type { ProjectInput } from "./schema";
import type { Actor, Db, ProjectDeleteResult, ProjectDetail, ProjectMutationResult } from "./types";

// 案件の詳細・作成・編集・削除（docs/designdoc/registration.md の「API」「つながりの決まり」）。実装は #49。
// どの関数も `organizationId` で絞り、他の組織のものは見つからないものとして扱う。

/** 見つからなければ（他の組織のものを含む）`null` */
export async function getProject(db: Db, organizationId: string, id: string): Promise<ProjectDetail | null> {
  throw new Error("not implemented");
}

/**
 * `input.clientId`・`input.contactIds` が同じ組織になければ `not_found`。
 * 別のクライアントの相手を含めば `invalid`（`contactIds`）。同じクライアントの同じ名前は `duplicate`（`name`）
 */
export async function createProject(db: Db, actor: Actor, input: ProjectInput): Promise<ProjectMutationResult> {
  throw new Error("not implemented");
}

/** 作成と同じ確認をする。資料は案件に付いたまま。`createdById` は変えない */
export async function updateProject(
  db: Db,
  actor: Actor,
  id: string,
  input: ProjectInput,
): Promise<ProjectMutationResult> {
  throw new Error("not implemented");
}

/** 資料が残っていれば `has_children`（`P2003` も同じ） */
export async function deleteProject(db: Db, organizationId: string, id: string): Promise<ProjectDeleteResult> {
  throw new Error("not implemented");
}

/** 選んだ相手がすべて `clientId` のクライアントの相手か（純粋な関数） */
export function checkProjectContacts(contacts: { id: string; clientId: string }[], clientId: string): boolean {
  throw new Error("not implemented");
}
