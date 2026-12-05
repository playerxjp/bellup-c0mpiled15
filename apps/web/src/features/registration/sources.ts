import { toDuplicateResult } from "./errors";
import {
  PROJECT_SOURCES_MAX_COUNT,
  PROJECT_SOURCES_TOTAL_MAX_LENGTH,
  REGISTRATION_MESSAGES,
  type SourceField,
  type SourceInput,
} from "./schema";
import type { Actor, Db, SourceDeleteResult, SourceDetail, SourceMutationResult } from "./types";

// 資料の詳細・作成・編集・削除（docs/designdoc/registration.md の「API」「1 案件あたりの資料の上限」）。
// どの関数も `organizationId` で絞り、他の組織のものは見つからないものとして扱う。

type Tx = Parameters<Parameters<Db["$transaction"]>[0]>[0];

/** 見つからなければ（他の組織のものを含む）`null` */
export async function getSource(db: Db, organizationId: string, id: string): Promise<SourceDetail | null> {
  const source = await db.source.findFirst({
    where: { id, organizationId },
    select: {
      id: true,
      kind: true,
      name: true,
      body: true,
      createdAt: true,
      updatedAt: true,
      project: { select: { id: true, name: true } },
      createdBy: { select: { id: true, name: true, email: true } },
    },
  });
  if (!source) return null;
  return {
    id: source.id,
    project: source.project,
    kind: source.kind,
    name: source.name,
    body: source.body,
    createdBy: source.createdBy,
    createdAt: source.createdAt,
    updatedAt: source.updatedAt,
  };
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
  const { organizationId } = actor;
  return withDuplicateResult(() =>
    db.$transaction(async (tx): Promise<SourceMutationResult> => {
      const project = await tx.project.findFirst({ where: { id: projectId, organizationId }, select: { id: true } });
      if (!project) return { ok: false, reason: "not_found" };

      const problem = await checkNameAndLimit(tx, projectId, null, input);
      if (problem) return problem;

      const created = await tx.source.create({
        data: {
          organizationId,
          projectId,
          kind: input.kind,
          name: input.name,
          body: input.body,
          createdById: actor.userId,
        },
        select: { id: true },
      });
      return { ok: true, id: created.id };
    }),
  );
}

/** 案件は変えない。上限は自分の古い本文を除いて確かめる。`createdById` は変えない */
export async function updateSource(
  db: Db,
  actor: Actor,
  id: string,
  input: SourceInput,
): Promise<SourceMutationResult> {
  return withDuplicateResult(() =>
    db.$transaction(async (tx): Promise<SourceMutationResult> => {
      const source = await tx.source.findFirst({
        where: { id, organizationId: actor.organizationId },
        select: { projectId: true },
      });
      if (!source) return { ok: false, reason: "not_found" };

      const problem = await checkNameAndLimit(tx, source.projectId, id, input);
      if (problem) return problem;

      await tx.source.update({
        where: { id },
        data: { kind: input.kind, name: input.name, body: input.body },
        select: { id: true },
      });
      return { ok: true, id };
    }),
  );
}

/** 同時に保存されて一意制約（`P2002`）に当たったときも `duplicate` にする */
async function withDuplicateResult(save: () => Promise<SourceMutationResult>): Promise<SourceMutationResult> {
  try {
    return await save();
  } catch (error) {
    const duplicate = toDuplicateResult<SourceField>(error, "name", REGISTRATION_MESSAGES.duplicateSourceName);
    if (duplicate) return duplicate;
    throw error;
  }
}

/** 同じ案件の同じ名前と、案件の資料の上限を確かめる。問題がなければ `null`。`id` は編集する資料（作成では `null`） */
async function checkNameAndLimit(
  tx: Tx,
  projectId: string,
  id: string | null,
  input: SourceInput,
): Promise<SourceMutationResult | null> {
  const duplicate = await tx.source.findFirst({
    where: { projectId, name: input.name, ...(id !== null && { id: { not: id } }) },
    select: { id: true },
  });
  if (duplicate) {
    return { ok: false, reason: "duplicate", fieldErrors: { name: REGISTRATION_MESSAGES.duplicateSourceName } };
  }

  // 本文の長さは JavaScript の文字列長で数える（PostgreSQL の length() はコードポイントで数えるので使わない）
  const sources = await tx.source.findMany({ where: { projectId }, select: { id: true, body: true } });
  const check = checkProjectSourceLimit({
    count: sources.length,
    totalLength: sources.reduce((total, source) => total + source.body.length, 0),
    body: input.body,
    replacingLength: id === null ? undefined : (sources.find((source) => source.id === id)?.body.length ?? 0),
  });
  if (check.ok) return null;
  const message =
    check.reason === "count"
      ? REGISTRATION_MESSAGES.projectSourcesTooMany
      : REGISTRATION_MESSAGES.projectSourcesTooLong(check.totalLength);
  return { ok: false, reason: "project_source_limit", fieldErrors: { body: message } };
}

/** 過去の返信案の記録（`reply_draft_source`）は `SetNull` で残る */
export async function deleteSource(db: Db, organizationId: string, id: string): Promise<SourceDeleteResult> {
  const source = await db.source.findFirst({ where: { id, organizationId }, select: { projectId: true } });
  if (!source) return { ok: false, reason: "not_found" };
  await db.source.delete({ where: { id }, select: { id: true } });
  return { ok: true, projectId: source.projectId };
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

/**
 * 1 案件あたりの資料の件数と本文の合計を確かめる（純粋な関数）。
 * 作成（`replacingLength` を省く）では 1 件増え、編集では件数は変わらない
 */
export function checkProjectSourceLimit(input: ProjectSourceLimitInput): ProjectSourceLimitCheck {
  const creating = input.replacingLength === undefined;
  const count = creating ? input.count + 1 : input.count;
  if (count > PROJECT_SOURCES_MAX_COUNT) return { ok: false, reason: "count" };

  const totalLength = input.totalLength - (input.replacingLength ?? 0) + input.body.length;
  if (totalLength > PROJECT_SOURCES_TOTAL_MAX_LENGTH) return { ok: false, reason: "total_length", totalLength };
  return { ok: true };
}
