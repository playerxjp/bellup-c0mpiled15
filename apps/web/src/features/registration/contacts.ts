import { toDuplicateResult } from "./errors";
import { type ContactInput, REGISTRATION_MESSAGES } from "./schema";
import type { Actor, ContactDeleteResult, ContactDetail, ContactMutationResult, ContactOption, Db } from "./types";

// 相手の詳細・作成・編集・削除（docs/designdoc/registration.md の「API」「重複」「つながりの決まり」）。
// どの関数も `organizationId` で絞り、他の組織のものは見つからないものとして扱う。

/** `$transaction` のコールバックが受け取るクライアント */
type Tx = Parameters<Parameters<Db["$transaction"]>[0]>[0];

/** 見つからなければ（他の組織のものを含む）`null` */
export async function getContact(db: Db, organizationId: string, id: string): Promise<ContactDetail | null> {
  const contact = await db.contact.findFirst({
    where: { id, organizationId },
    select: {
      id: true,
      client: { select: { id: true, name: true } },
      name: true,
      title: true,
      email: true,
      createdBy: { select: { id: true, name: true, email: true } },
      createdAt: true,
      updatedAt: true,
      projects: { orderBy: { project: { name: "asc" } }, select: { project: { select: { id: true, name: true } } } },
    },
  });
  if (!contact) return null;
  return {
    id: contact.id,
    client: contact.client,
    name: contact.name,
    title: contact.title,
    email: contact.email,
    createdBy: contact.createdBy,
    createdAt: contact.createdAt,
    updatedAt: contact.updatedAt,
    projects: contact.projects.map(({ project }) => project),
  };
}

/** 案件のフォームの選択肢。クライアントの相手を名前順に。クライアントが同じ組織になければ空 */
export async function listContactsOfClient(db: Db, organizationId: string, clientId: string): Promise<ContactOption[]> {
  return db.contact.findMany({
    where: { organizationId, clientId },
    orderBy: { name: "asc" },
    select: { id: true, name: true, title: true, email: true },
  });
}

const duplicateEmail = {
  ok: false,
  reason: "duplicate",
  fieldErrors: { email: REGISTRATION_MESSAGES.duplicateContactEmail },
} as const;

/** クライアントが同じ組織にあるか */
async function clientExists(tx: Tx, organizationId: string, clientId: string): Promise<boolean> {
  const client = await tx.client.findFirst({ where: { id: clientId, organizationId }, select: { id: true } });
  return client !== null;
}

/**
 * 同じ組織に同じメールアドレスの相手がいるか（`exceptId` は編集中の自分）。
 * 保存するときに小文字にそろえているが、大文字・小文字を区別せずに比べる。メールアドレスがなければ `false`
 */
async function hasSameEmail(tx: Tx, organizationId: string, email: string | null, exceptId?: string): Promise<boolean> {
  if (email === null) return false;
  const found = await tx.contact.findFirst({
    where: {
      organizationId,
      email: { equals: email, mode: "insensitive" },
      ...(exceptId ? { NOT: { id: exceptId } } : {}),
    },
    select: { id: true },
  });
  return found !== null;
}

/** 一意制約（`P2002`）ならメールアドレスの `duplicate` にし、ほかのエラーはそのまま投げる */
function duplicateOrThrow(error: unknown) {
  const duplicate = toDuplicateResult(error, "email", REGISTRATION_MESSAGES.duplicateContactEmail);
  if (duplicate) return duplicate;
  throw error;
}

/** `input.clientId` が同じ組織になければ `not_found`。同じメールアドレスは `duplicate`（`email`） */
export async function createContact(db: Db, actor: Actor, input: ContactInput): Promise<ContactMutationResult> {
  try {
    return await db.$transaction(async (tx): Promise<ContactMutationResult> => {
      if (!(await clientExists(tx, actor.organizationId, input.clientId))) return { ok: false, reason: "not_found" };
      if (await hasSameEmail(tx, actor.organizationId, input.email)) return duplicateEmail;
      const created = await tx.contact.create({
        data: {
          organizationId: actor.organizationId,
          clientId: input.clientId,
          name: input.name,
          title: input.title,
          email: input.email,
          createdById: actor.userId,
        },
        select: { id: true },
      });
      return { ok: true, id: created.id };
    });
  } catch (error) {
    return duplicateOrThrow(error);
  }
}

/** 案件に入っている相手のクライアントを変えようとしたら `contact_in_projects`。`createdById` は変えない */
export async function updateContact(
  db: Db,
  actor: Actor,
  id: string,
  input: ContactInput,
): Promise<ContactMutationResult> {
  const { organizationId } = actor;
  try {
    return await db.$transaction(async (tx): Promise<ContactMutationResult> => {
      const current = await tx.contact.findFirst({
        where: { id, organizationId },
        select: { clientId: true, _count: { select: { projects: true } } },
      });
      if (!current) return { ok: false, reason: "not_found" };
      if (input.clientId !== current.clientId) {
        if (!(await clientExists(tx, organizationId, input.clientId))) return { ok: false, reason: "not_found" };
        if (current._count.projects > 0) {
          return {
            ok: false,
            reason: "contact_in_projects",
            fieldErrors: { clientId: REGISTRATION_MESSAGES.contactInProjects },
          };
        }
      }
      if (await hasSameEmail(tx, organizationId, input.email, id)) return duplicateEmail;
      await tx.contact.update({
        where: { id, organizationId },
        data: { clientId: input.clientId, name: input.name, title: input.title, email: input.email },
        select: { id: true },
      });
      return { ok: true, id };
    });
  } catch (error) {
    return duplicateOrThrow(error);
  }
}

/**
 * この相手しかいない案件があれば `last_contact_of_project`（案件名は名前順）。
 * なければ削除し、`project_contact` の行は外部キーの `onDelete: Cascade` で消える（案件は残る）。
 * 案件の相手の編集と同時に起きても相手 0 人の案件を作らないよう、`Serializable` のトランザクションで行う。
 * 直列化の失敗（`P2034`）は想定外の例外としてそのまま投げる。
 */
export async function deleteContact(db: Db, organizationId: string, id: string): Promise<ContactDeleteResult> {
  return db.$transaction(
    async (tx): Promise<ContactDeleteResult> => {
      const contact = await tx.contact.findFirst({
        where: { id, organizationId },
        select: {
          clientId: true,
          projects: {
            orderBy: { project: { name: "asc" } },
            select: { project: { select: { name: true, _count: { select: { contacts: true } } } } },
          },
        },
      });
      if (!contact) return { ok: false, reason: "not_found" };
      const projectNames = contact.projects
        .filter(({ project }) => project._count.contacts <= 1)
        .map(({ project }) => project.name);
      if (projectNames.length > 0) return { ok: false, reason: "last_contact_of_project", projectNames };
      await tx.contact.delete({ where: { id, organizationId }, select: { id: true } });
      return { ok: true, clientId: contact.clientId };
    },
    { isolationLevel: "Serializable" },
  );
}
