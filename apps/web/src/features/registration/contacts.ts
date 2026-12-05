// biome-ignore-all lint/correctness/noUnusedFunctionParameters: シグネチャだけを決めた段階。実装するときにこの行を消す
import type { ContactInput } from "./schema";
import type { Actor, ContactDeleteResult, ContactDetail, ContactMutationResult, ContactOption, Db } from "./types";

// 相手の詳細・作成・編集・削除（docs/designdoc/registration.md の「API」「つながりの決まり」）。実装は #48。
// どの関数も `organizationId` で絞り、他の組織のものは見つからないものとして扱う。

/** 見つからなければ（他の組織のものを含む）`null` */
export async function getContact(db: Db, organizationId: string, id: string): Promise<ContactDetail | null> {
  throw new Error("not implemented");
}

/** 案件のフォームの選択肢。クライアントの相手を名前順に。クライアントが同じ組織になければ空 */
export async function listContactsOfClient(db: Db, organizationId: string, clientId: string): Promise<ContactOption[]> {
  throw new Error("not implemented");
}

/** `input.clientId` が同じ組織になければ `not_found`。同じメールアドレスは `duplicate`（`email`） */
export async function createContact(db: Db, actor: Actor, input: ContactInput): Promise<ContactMutationResult> {
  throw new Error("not implemented");
}

/** 案件に入っている相手のクライアントを変えようとしたら `contact_in_projects`。`createdById` は変えない */
export async function updateContact(
  db: Db,
  actor: Actor,
  id: string,
  input: ContactInput,
): Promise<ContactMutationResult> {
  throw new Error("not implemented");
}

/** この相手しかいない案件があれば `last_contact_of_project`。`Serializable` のトランザクションで行う */
export async function deleteContact(db: Db, organizationId: string, id: string): Promise<ContactDeleteResult> {
  throw new Error("not implemented");
}
