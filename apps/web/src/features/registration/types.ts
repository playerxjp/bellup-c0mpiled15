import type { prisma } from "@/server/db";
import type { SourceKind } from "../reply-draft/schema";
import type { ClientField, ContactField, ProjectField, SourceField } from "./schema";

// 画面・Server Action・src/features/registration/ の関数の間で使う型（docs/designdoc/registration.md の「API」）。

/** DB を使う関数が受け取る Prisma Client。Vitest では偽の DB を渡す */
export type Db = typeof prisma;

/** 書き込む人と組織。`requireRegistryContext()` の戻り値と同じ形 */
export type Actor = { organizationId: string; userId: string };

/** 作成者。ユーザーが削除されていれば `null`（画面では「—」） */
export type Creator = { id: string; name: string; email: string } | null;

/** 作成者・作成日時・更新日時 */
export type RecordStamp = {
  createdBy: Creator;
  createdAt: Date;
  updatedAt: Date;
};

// --- 一覧と詳細（読み取り関数は見つからなければ null を返す） ---

/** `/clients` の 1 行。相手・案件のフォームのクライアントの選択肢にも使う */
export type ClientListItem = {
  id: string;
  name: string;
  contactCount: number;
  projectCount: number;
};

/** 案件のフォームの相手の選択肢 */
export type ContactOption = {
  id: string;
  name: string;
  title: string | null;
  email: string | null;
};

export type ClientDetail = RecordStamp & {
  id: string;
  name: string;
  /** 名前順 */
  contacts: ContactOption[];
  /** 名前順 */
  projects: { id: string; name: string; sourceCount: number }[];
};

export type ContactDetail = RecordStamp & {
  id: string;
  client: { id: string; name: string };
  name: string;
  title: string | null;
  email: string | null;
  /** 入っている案件。名前順 */
  projects: { id: string; name: string }[];
};

export type ProjectDetail = RecordStamp & {
  id: string;
  client: { id: string; name: string };
  name: string;
  summary: string;
  /** 名前順 */
  contacts: ContactOption[];
  /** 名前順。本文は文字数だけ */
  sources: { id: string; kind: SourceKind; name: string; bodyLength: number }[];
  /** 資料の本文の合計（`PROJECT_SOURCES_TOTAL_MAX_LENGTH` と並べて表示する） */
  sourcesTotalLength: number;
};

export type SourceDetail = RecordStamp & {
  id: string;
  project: { id: string; name: string };
  kind: SourceKind;
  name: string;
  body: string;
};

// --- 書き込みの結果 ---

/** 欄ごとの利用者に見せる理由 */
export type FieldErrors<F extends string> = Partial<Record<F, string>>;

/**
 * 作成・編集の結果。`not_found` は対象や参照先（作成時の `clientId`・`projectId`、案件の `contactIds`）が
 * 同じ組織にないとき。Server Action は `notFound()` を呼ぶ。ほかの理由は欄の下に表示する。
 */
export type MutationResult<F extends string, R extends string = never> =
  | { ok: true; id: string }
  | { ok: false; reason: "not_found" }
  | { ok: false; reason: "invalid" | "duplicate" | R; fieldErrors: FieldErrors<F> };

export type ClientMutationResult = MutationResult<ClientField>;
/** `contact_in_projects` は案件に入っている相手のクライアントを変えようとしたとき（`clientId` の欄に表示する） */
export type ContactMutationResult = MutationResult<ContactField, "contact_in_projects">;
/** 相手が 0 人・別のクライアントの相手を含むときは `invalid`（`contactIds` の欄に表示する） */
export type ProjectMutationResult = MutationResult<ProjectField>;
/** `project_source_limit` は 1 案件あたりの資料の件数か本文の合計を超えるとき（`body` の欄に表示する） */
export type SourceMutationResult = MutationResult<SourceField, "project_source_limit">;

/** 削除の結果。`Ok` は成功時に添えるもの（移り先の親の ID）、`Failure` は利用者に見せる理由 */
export type DeleteResult<Ok extends object = object, Failure = never> =
  | ({ ok: true } & Ok)
  | { ok: false; reason: "not_found" }
  | Failure;

export type ClientDeleteResult = DeleteResult<
  object,
  { ok: false; reason: "has_children"; contactCount: number; projectCount: number }
>;
export type ContactDeleteResult = DeleteResult<
  { clientId: string },
  { ok: false; reason: "last_contact_of_project"; projectNames: string[] }
>;
export type ProjectDeleteResult = DeleteResult<
  { clientId: string },
  { ok: false; reason: "has_children"; sourceCount: number }
>;
export type SourceDeleteResult = DeleteResult<{ projectId: string }>;
