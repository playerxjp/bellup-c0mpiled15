// biome-ignore-all lint/correctness/noUnusedFunctionParameters: シグネチャだけを決めた段階。実装するときにこの行を消す
import type { ClientInput } from "./schema";
import type { Actor, ClientDeleteResult, ClientDetail, ClientListItem, ClientMutationResult, Db } from "./types";

// クライアントの一覧・詳細・作成・編集・削除（docs/designdoc/registration.md の「API」）。実装は #48。
// どの関数も `organizationId` で絞り、他の組織のものは見つからないものとして扱う。

/** 自分の組織のクライアントを名前順に */
export async function listClients(db: Db, organizationId: string): Promise<ClientListItem[]> {
  throw new Error("not implemented");
}

/** 見つからなければ（他の組織のものを含む）`null` */
export async function getClient(db: Db, organizationId: string, id: string): Promise<ClientDetail | null> {
  throw new Error("not implemented");
}

/** `createdById` に `actor.userId` を入れる。同じ組織の同じ名前は `duplicate`（`name`） */
export async function createClient(db: Db, actor: Actor, input: ClientInput): Promise<ClientMutationResult> {
  throw new Error("not implemented");
}

/** `createdById` は変えない */
export async function updateClient(
  db: Db,
  actor: Actor,
  id: string,
  input: ClientInput,
): Promise<ClientMutationResult> {
  throw new Error("not implemented");
}

/** 相手か案件が残っていれば `has_children`（`P2003` も同じ） */
export async function deleteClient(db: Db, organizationId: string, id: string): Promise<ClientDeleteResult> {
  throw new Error("not implemented");
}
