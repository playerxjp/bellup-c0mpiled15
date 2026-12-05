import { isForeignKeyViolation, toDuplicateResult } from "./errors";
import { type ClientInput, REGISTRATION_MESSAGES } from "./schema";
import type { Actor, ClientDeleteResult, ClientDetail, ClientListItem, ClientMutationResult, Db } from "./types";

// クライアントの一覧・詳細・作成・編集・削除（docs/designdoc/registration.md の「API」「重複」「削除」）。
// どの関数も `organizationId` で絞り、他の組織のものは見つからないものとして扱う。

const creatorSelect = { select: { id: true, name: true, email: true } } as const;

/** 自分の組織のクライアントを名前順に */
export async function listClients(db: Db, organizationId: string): Promise<ClientListItem[]> {
  const clients = await db.client.findMany({
    where: { organizationId },
    orderBy: { name: "asc" },
    select: { id: true, name: true, _count: { select: { contacts: true, projects: true } } },
  });
  return clients.map((client) => ({
    id: client.id,
    name: client.name,
    contactCount: client._count.contacts,
    projectCount: client._count.projects,
  }));
}

/** 見つからなければ（他の組織のものを含む）`null` */
export async function getClient(db: Db, organizationId: string, id: string): Promise<ClientDetail | null> {
  const client = await db.client.findFirst({
    where: { id, organizationId },
    select: {
      id: true,
      name: true,
      createdBy: creatorSelect,
      createdAt: true,
      updatedAt: true,
      contacts: { orderBy: { name: "asc" }, select: { id: true, name: true, title: true, email: true } },
      projects: { orderBy: { name: "asc" }, select: { id: true, name: true, _count: { select: { sources: true } } } },
    },
  });
  if (!client) return null;
  return {
    id: client.id,
    name: client.name,
    createdBy: client.createdBy,
    createdAt: client.createdAt,
    updatedAt: client.updatedAt,
    contacts: client.contacts,
    projects: client.projects.map((project) => ({
      id: project.id,
      name: project.name,
      sourceCount: project._count.sources,
    })),
  };
}

const duplicateName = {
  ok: false,
  reason: "duplicate",
  fieldErrors: { name: REGISTRATION_MESSAGES.duplicateClientName },
} as const;

/** 同じ組織に同じ名前のクライアントがあるか（`exceptId` は編集中の自分） */
async function hasSameName(db: Db, organizationId: string, name: string, exceptId?: string): Promise<boolean> {
  const found = await db.client.findFirst({
    where: { organizationId, name, ...(exceptId ? { NOT: { id: exceptId } } : {}) },
    select: { id: true },
  });
  return found !== null;
}

/** 一意制約（`P2002`）なら名前の `duplicate` にし、ほかのエラーはそのまま投げる */
function duplicateOrThrow(error: unknown) {
  const duplicate = toDuplicateResult(error, "name", REGISTRATION_MESSAGES.duplicateClientName);
  if (duplicate) return duplicate;
  throw error;
}

/** `createdById` に `actor.userId` を入れる。同じ組織の同じ名前は `duplicate`（`name`） */
export async function createClient(db: Db, actor: Actor, input: ClientInput): Promise<ClientMutationResult> {
  if (await hasSameName(db, actor.organizationId, input.name)) return duplicateName;
  try {
    const created = await db.client.create({
      data: { organizationId: actor.organizationId, name: input.name, createdById: actor.userId },
      select: { id: true },
    });
    return { ok: true, id: created.id };
  } catch (error) {
    return duplicateOrThrow(error);
  }
}

/** `createdById` は変えない */
export async function updateClient(
  db: Db,
  actor: Actor,
  id: string,
  input: ClientInput,
): Promise<ClientMutationResult> {
  const current = await db.client.findFirst({
    where: { id, organizationId: actor.organizationId },
    select: { id: true },
  });
  if (!current) return { ok: false, reason: "not_found" };
  if (await hasSameName(db, actor.organizationId, input.name, id)) return duplicateName;
  try {
    await db.client.update({
      where: { id, organizationId: actor.organizationId },
      data: { name: input.name },
      select: { id: true },
    });
    return { ok: true, id };
  } catch (error) {
    return duplicateOrThrow(error);
  }
}

/** 相手と案件の件数。見つからなければ `null` */
async function countChildren(db: Db, organizationId: string, id: string) {
  const client = await db.client.findFirst({
    where: { id, organizationId },
    select: { _count: { select: { contacts: true, projects: true } } },
  });
  return client ? { contactCount: client._count.contacts, projectCount: client._count.projects } : null;
}

/** 相手か案件が残っていれば `has_children`（`P2003` も同じ） */
export async function deleteClient(db: Db, organizationId: string, id: string): Promise<ClientDeleteResult> {
  const counts = await countChildren(db, organizationId, id);
  if (!counts) return { ok: false, reason: "not_found" };
  if (counts.contactCount > 0 || counts.projectCount > 0) return { ok: false, reason: "has_children", ...counts };
  try {
    await db.client.delete({ where: { id, organizationId }, select: { id: true } });
    return { ok: true };
  } catch (error) {
    // 確かめた後に相手か案件が足された。数え直して同じ理由を返す
    if (!isForeignKeyViolation(error)) throw error;
    const latest = await countChildren(db, organizationId, id);
    if (!latest) return { ok: false, reason: "not_found" };
    return { ok: false, reason: "has_children", ...latest };
  }
}
