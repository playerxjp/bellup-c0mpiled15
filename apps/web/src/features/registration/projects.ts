import { isForeignKeyViolation, toDuplicateResult } from "./errors";
import { type ProjectField, type ProjectInput, REGISTRATION_MESSAGES } from "./schema";
import type { Actor, Db, ProjectDeleteResult, ProjectDetail, ProjectMutationResult } from "./types";

// 案件の詳細・作成・編集・削除（docs/designdoc/registration.md の「API」「つながりの決まり」）。
// どの関数も `organizationId` で絞り、他の組織のものは見つからないものとして扱う。

type Tx = Parameters<Parameters<Db["$transaction"]>[0]>[0];

/** 見つからなければ（他の組織のものを含む）`null` */
export async function getProject(db: Db, organizationId: string, id: string): Promise<ProjectDetail | null> {
  const project = await db.project.findFirst({
    where: { id, organizationId },
    select: {
      id: true,
      name: true,
      summary: true,
      createdAt: true,
      updatedAt: true,
      client: { select: { id: true, name: true } },
      createdBy: { select: { id: true, name: true, email: true } },
      contacts: {
        select: { contact: { select: { id: true, name: true, title: true, email: true } } },
        orderBy: { contact: { name: "asc" } },
      },
      sources: { select: { id: true, kind: true, name: true, body: true }, orderBy: { name: "asc" } },
    },
  });
  if (!project) return null;

  const sources = project.sources.map(({ id, kind, name, body }) => ({ id, kind, name, bodyLength: body.length }));
  return {
    id: project.id,
    client: project.client,
    name: project.name,
    summary: project.summary,
    contacts: project.contacts.map(({ contact }) => contact),
    sources,
    sourcesTotalLength: sources.reduce((total, source) => total + source.bodyLength, 0),
    createdBy: project.createdBy,
    createdAt: project.createdAt,
    updatedAt: project.updatedAt,
  };
}

/**
 * `input.clientId`・`input.contactIds` が同じ組織になければ `not_found`。
 * 別のクライアントの相手を含めば `invalid`（`contactIds`）。同じクライアントの同じ名前は `duplicate`（`name`）
 */
export async function createProject(db: Db, actor: Actor, input: ProjectInput): Promise<ProjectMutationResult> {
  return saveProject(db, actor, null, input);
}

/** 作成と同じ確認をする。資料は案件に付いたまま。`createdById` は変えない */
export async function updateProject(
  db: Db,
  actor: Actor,
  id: string,
  input: ProjectInput,
): Promise<ProjectMutationResult> {
  return saveProject(db, actor, id, input);
}

/** 作成（`id` が `null`）と編集で共通の確認と保存 */
async function saveProject(
  db: Db,
  actor: Actor,
  id: string | null,
  input: ProjectInput,
): Promise<ProjectMutationResult> {
  const { organizationId } = actor;
  try {
    return await db.$transaction(async (tx): Promise<ProjectMutationResult> => {
      if (id !== null) {
        const project = await tx.project.findFirst({ where: { id, organizationId }, select: { id: true } });
        if (!project) return { ok: false, reason: "not_found" };
      }

      const reference = await checkReferences(tx, organizationId, input);
      if (reference) return reference;

      const duplicate = await tx.project.findFirst({
        where: { clientId: input.clientId, name: input.name, ...(id !== null && { id: { not: id } }) },
        select: { id: true },
      });
      if (duplicate) return duplicateName();

      const data = { clientId: input.clientId, name: input.name, summary: input.summary };
      const contacts = input.contactIds.map((contactId) => ({ contactId }));
      if (id === null) {
        const created = await tx.project.create({
          data: { ...data, organizationId, createdById: actor.userId, contacts: { create: contacts } },
          select: { id: true },
        });
        return { ok: true, id: created.id };
      }
      await tx.project.update({
        where: { id },
        data: { ...data, contacts: { deleteMany: {}, create: contacts } },
        select: { id: true },
      });
      return { ok: true, id };
    });
  } catch (error) {
    const duplicate = toDuplicateResult<ProjectField>(error, "name", REGISTRATION_MESSAGES.duplicateProjectName);
    if (duplicate) return duplicate;
    throw error;
  }
}

/** クライアントと相手が同じ組織にあり、相手がすべてそのクライアントのものか。問題がなければ `null` */
async function checkReferences(
  tx: Tx,
  organizationId: string,
  input: ProjectInput,
): Promise<ProjectMutationResult | null> {
  if (input.contactIds.length === 0) {
    return {
      ok: false,
      reason: "invalid",
      fieldErrors: { contactIds: REGISTRATION_MESSAGES.projectContactsRequired },
    };
  }

  const client = await tx.client.findFirst({
    where: { id: input.clientId, organizationId },
    select: { id: true },
  });
  if (!client) return { ok: false, reason: "not_found" };

  const contacts = await tx.contact.findMany({
    where: { id: { in: input.contactIds }, organizationId },
    select: { id: true, clientId: true },
  });
  if (contacts.length !== new Set(input.contactIds).size) return { ok: false, reason: "not_found" };

  if (!checkProjectContacts(contacts, input.clientId)) {
    return {
      ok: false,
      reason: "invalid",
      fieldErrors: { contactIds: REGISTRATION_MESSAGES.projectContactsOtherClient },
    };
  }
  return null;
}

function duplicateName(): ProjectMutationResult {
  return { ok: false, reason: "duplicate", fieldErrors: { name: REGISTRATION_MESSAGES.duplicateProjectName } };
}

/** 資料が残っていれば `has_children`（`P2003` も同じ） */
export async function deleteProject(db: Db, organizationId: string, id: string): Promise<ProjectDeleteResult> {
  const project = await db.project.findFirst({ where: { id, organizationId }, select: { clientId: true } });
  if (!project) return { ok: false, reason: "not_found" };

  const sourceCount = await db.source.count({ where: { projectId: id } });
  if (sourceCount > 0) return { ok: false, reason: "has_children", sourceCount };

  try {
    await db.project.delete({ where: { id }, select: { id: true } });
  } catch (error) {
    if (!isForeignKeyViolation(error)) throw error;
    // 確かめた後で資料が足された
    const added = await db.source.count({ where: { projectId: id } });
    return { ok: false, reason: "has_children", sourceCount: Math.max(added, 1) };
  }
  return { ok: true, clientId: project.clientId };
}

/**
 * 選んだ相手がすべて `clientId` のクライアントの相手か（純粋な関数）。
 * 相手が 0 人なら `false`（案件の相手は 1 人以上）
 */
export function checkProjectContacts(contacts: { id: string; clientId: string }[], clientId: string): boolean {
  return contacts.length > 0 && contacts.every((contact) => contact.clientId === clientId);
}
