import { describe, expect, it, vi } from "vitest";
import {
  PROJECT_SOURCES_MAX_COUNT,
  PROJECT_SOURCES_TOTAL_MAX_LENGTH,
  REGISTRATION_MESSAGES,
  type SourceInput,
} from "./schema";
import { checkProjectSourceLimit, createSource, deleteSource, getSource, updateSource } from "./sources";
import type { Actor, Db } from "./types";

type Where = Record<string, unknown>;

/** where の各キーを、値・`{ not }` で比べる。条件を渡し忘れると別の組織の行も当たる */
function matches(row: Record<string, unknown>, where: Where = {}): boolean {
  return Object.entries(where).every(([key, condition]) => {
    if (condition !== null && typeof condition === "object" && "not" in condition) return row[key] !== condition.not;
    return row[key] === condition;
  });
}

const prismaError = (code: string) => Object.assign(new Error(code), { code });

type SourceRow = {
  id: string;
  organizationId: string;
  projectId: string;
  kind: "internal_chat" | "contract" | "proposal";
  name: string;
  body: string;
  createdById: string | null;
  createdAt: Date;
  updatedAt: Date;
};

const CREATED_AT = new Date("2026-12-01T00:00:00Z");

function sourceRow(overrides: Partial<SourceRow> & Pick<SourceRow, "id" | "name">): SourceRow {
  return {
    organizationId: "org-a",
    projectId: "project-a",
    kind: "internal_chat",
    body: "本文",
    createdById: null,
    createdAt: CREATED_AT,
    updatedAt: CREATED_AT,
    ...overrides,
  };
}

/** 組織 org-a に案件 project-a・project-a2、組織 org-b に project-b を置いた偽の DB */
function createFakeDb(initialSources?: SourceRow[]) {
  const users = [{ id: "user-1", name: "山田", email: "yamada@example.com" }];
  const projects = [
    { id: "project-a", organizationId: "org-a", name: "案件A" },
    { id: "project-a2", organizationId: "org-a", name: "案件A2" },
    { id: "project-b", organizationId: "org-b", name: "別の組織の案件" },
  ];
  const sources: SourceRow[] = initialSources ?? [
    sourceRow({ id: "source-1", name: "議事録", body: "こんにちは", createdById: "user-1" }),
    sourceRow({ id: "source-b", organizationId: "org-b", projectId: "project-b", name: "別の組織の資料" }),
  ];
  let nextId = 1;

  const assertUnique = (projectId: string, name: string, exceptId?: string) => {
    if (sources.some((s) => s.projectId === projectId && s.name === name && s.id !== exceptId)) {
      throw prismaError("P2002");
    }
  };

  const db = {
    $transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) => fn(db)),
    project: {
      findFirst: vi.fn(async ({ where }: { where: Where }) => projects.find((p) => matches(p, where)) ?? null),
    },
    source: {
      findFirst: vi.fn(async ({ where }: { where: Where }) => {
        const source = sources.find((s) => matches(s, where));
        if (!source) return null;
        const project = projects.find((p) => p.id === source.projectId);
        return {
          ...source,
          project: project && { id: project.id, name: project.name },
          createdBy: users.find((u) => u.id === source.createdById) ?? null,
        };
      }),
      findMany: vi.fn(async ({ where }: { where: Where }) => sources.filter((s) => matches(s, where))),
      create: vi.fn(async ({ data }: { data: Omit<SourceRow, "id" | "createdAt" | "updatedAt"> }) => {
        assertUnique(data.projectId, data.name);
        const row = { ...data, id: `new-${nextId++}`, createdAt: new Date(), updatedAt: new Date() };
        sources.push(row);
        return { id: row.id };
      }),
      update: vi.fn(async ({ where, data }: { where: { id: string }; data: Partial<SourceRow> }) => {
        const row = sources.find((s) => s.id === where.id);
        if (!row) throw prismaError("P2025");
        assertUnique(row.projectId, data.name ?? row.name, row.id);
        Object.assign(row, data, { updatedAt: new Date() });
        return { id: row.id };
      }),
      delete: vi.fn(async ({ where }: { where: { id: string } }) => {
        const index = sources.findIndex((s) => s.id === where.id);
        if (index < 0) throw prismaError("P2025");
        sources.splice(index, 1);
        return { id: where.id };
      }),
    },
  };
  return { db: db as unknown as Db, fake: db, sources };
}

const actorA: Actor = { organizationId: "org-a", userId: "user-2" };
const actorB: Actor = { organizationId: "org-b", userId: "user-3" };

function input(overrides: Partial<SourceInput> = {}): SourceInput {
  return { kind: "contract", name: "契約書", body: "第 1 条", ...overrides };
}

/** 案件 project-a に、本文の合計が `totalLength` になる資料を `count` 件置く */
function filledSources(count: number, totalLength: number): SourceRow[] {
  return Array.from({ length: count }, (_, i) => {
    const length = Math.floor(totalLength / count) + (i < totalLength % count ? 1 : 0);
    return sourceRow({ id: `fill-${i}`, name: `資料 ${i}`, body: "あ".repeat(length) });
  });
}

describe("checkProjectSourceLimit", () => {
  it("作成: 20 件目は可、21 件目は count", () => {
    expect(PROJECT_SOURCES_MAX_COUNT).toBe(20);
    expect(checkProjectSourceLimit({ count: 19, totalLength: 0, body: "a" })).toEqual({ ok: true });
    expect(checkProjectSourceLimit({ count: 20, totalLength: 0, body: "a" })).toEqual({ ok: false, reason: "count" });
  });

  it("作成: 本文の合計 100,000 文字は可、100,001 文字は total_length（保存した後の合計を添える）", () => {
    expect(PROJECT_SOURCES_TOTAL_MAX_LENGTH).toBe(100_000);
    expect(checkProjectSourceLimit({ count: 5, totalLength: 99_990, body: "a".repeat(10) })).toEqual({ ok: true });
    expect(checkProjectSourceLimit({ count: 5, totalLength: 99_990, body: "a".repeat(11) })).toEqual({
      ok: false,
      reason: "total_length",
      totalLength: 100_001,
    });
  });

  it("本文は JavaScript の文字列長で数える（絵文字は 2）", () => {
    expect(checkProjectSourceLimit({ count: 0, totalLength: 99_998, body: "😀" })).toEqual({ ok: true });
    expect(checkProjectSourceLimit({ count: 0, totalLength: 99_999, body: "😀" })).toEqual({
      ok: false,
      reason: "total_length",
      totalLength: 100_001,
    });
  });

  it("編集: 件数は増えないので 20 件のままなら可", () => {
    expect(checkProjectSourceLimit({ count: 20, totalLength: 100, body: "a", replacingLength: 5 })).toEqual({
      ok: true,
    });
  });

  it("編集: 自分の古い本文を合計から除く", () => {
    // 合計 100,000（うち自分 1,000）。自分を 1,000 文字のまま保存するのは可、1,001 文字は不可
    expect(
      checkProjectSourceLimit({ count: 20, totalLength: 100_000, body: "a".repeat(1_000), replacingLength: 1_000 }),
    ).toEqual({ ok: true });
    expect(
      checkProjectSourceLimit({ count: 20, totalLength: 100_000, body: "a".repeat(1_001), replacingLength: 1_000 }),
    ).toEqual({ ok: false, reason: "total_length", totalLength: 100_001 });
  });

  it("件数と合計の両方を超えるときは count を返す", () => {
    expect(checkProjectSourceLimit({ count: 20, totalLength: 100_000, body: "a" })).toEqual({
      ok: false,
      reason: "count",
    });
  });
});

describe("getSource", () => {
  it("案件・種類・名前・本文・作成者・日時を返す", async () => {
    const { db } = createFakeDb();
    expect(await getSource(db, "org-a", "source-1")).toEqual({
      id: "source-1",
      project: { id: "project-a", name: "案件A" },
      kind: "internal_chat",
      name: "議事録",
      body: "こんにちは",
      createdBy: { id: "user-1", name: "山田", email: "yamada@example.com" },
      createdAt: CREATED_AT,
      updatedAt: CREATED_AT,
    });
  });

  it("organizationId で絞る。別の組織の ID・存在しない ID では null", async () => {
    const { db, fake } = createFakeDb();
    expect(await getSource(db, "org-a", "source-b")).toBeNull();
    expect(await getSource(db, "org-b", "source-1")).toBeNull();
    expect(await getSource(db, "org-a", "missing")).toBeNull();
    expect(fake.source.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: "source-b", organizationId: "org-a" } }),
    );
  });
});

describe("createSource", () => {
  it("作成し、organizationId・projectId と createdById に actor.userId を入れる", async () => {
    const { db, fake, sources } = createFakeDb();
    expect(await createSource(db, actorA, "project-a", input())).toEqual({ ok: true, id: "new-1" });
    expect(sources.find((s) => s.id === "new-1")).toMatchObject({
      organizationId: "org-a",
      projectId: "project-a",
      kind: "contract",
      name: "契約書",
      body: "第 1 条",
      createdById: "user-2",
    });
    expect(fake.$transaction).toHaveBeenCalledTimes(1);
  });

  it("案件が同じ組織になければ not_found", async () => {
    const { db, fake } = createFakeDb();
    expect(await createSource(db, actorA, "project-b", input())).toEqual({ ok: false, reason: "not_found" });
    expect(await createSource(db, actorB, "project-a", input())).toEqual({ ok: false, reason: "not_found" });
    expect(await createSource(db, actorA, "missing", input())).toEqual({ ok: false, reason: "not_found" });
    expect(fake.source.create).not.toHaveBeenCalled();
  });

  it("同じ案件の同じ名前は duplicate（先の確認）", async () => {
    const { db, fake } = createFakeDb();
    expect(await createSource(db, actorA, "project-a", input({ name: "議事録" }))).toEqual({
      ok: false,
      reason: "duplicate",
      fieldErrors: { name: "この案件に同じ名前の資料があります" },
    });
    expect(fake.source.create).not.toHaveBeenCalled();
  });

  it("同時に保存されて P2002 に当たっても duplicate", async () => {
    const { db, fake } = createFakeDb();
    fake.source.create.mockRejectedValueOnce(prismaError("P2002"));
    expect(await createSource(db, actorA, "project-a", input())).toEqual({
      ok: false,
      reason: "duplicate",
      fieldErrors: { name: REGISTRATION_MESSAGES.duplicateSourceName },
    });
  });

  it("想定外のエラーはそのまま投げる", async () => {
    const { db, fake } = createFakeDb();
    fake.source.create.mockRejectedValueOnce(prismaError("P1001"));
    await expect(createSource(db, actorA, "project-a", input())).rejects.toThrow("P1001");
  });

  it("別の案件なら同じ名前で作れる", async () => {
    const { db } = createFakeDb();
    expect(await createSource(db, actorA, "project-a2", input({ name: "議事録" }))).toEqual({
      ok: true,
      id: "new-1",
    });
  });

  it("20 件目は作れ、21 件目は project_source_limit", async () => {
    const { db, sources } = createFakeDb(filledSources(19, 19));
    expect(await createSource(db, actorA, "project-a", input({ name: "20 件目" }))).toEqual({
      ok: true,
      id: "new-1",
    });
    expect(await createSource(db, actorA, "project-a", input({ name: "21 件目" }))).toEqual({
      ok: false,
      reason: "project_source_limit",
      fieldErrors: { body: "1 つの案件に登録できる資料は 20 件までです" },
    });
    expect(sources).toHaveLength(20);
  });

  it("本文の合計 100,000 文字は作れ、100,001 文字は project_source_limit（いまの合計を添える）", async () => {
    const ok = createFakeDb(filledSources(5, 99_990));
    expect(await createSource(ok.db, actorA, "project-a", input({ body: "a".repeat(10) }))).toEqual({
      ok: true,
      id: "new-1",
    });

    const over = createFakeDb(filledSources(5, 99_990));
    expect(await createSource(over.db, actorA, "project-a", input({ body: "a".repeat(11) }))).toEqual({
      ok: false,
      reason: "project_source_limit",
      fieldErrors: { body: "1 つの案件の資料の本文は合計 100,000 文字までです（いま 100,001 文字）" },
    });
    expect(over.fake.source.create).not.toHaveBeenCalled();
  });

  it("上限はその案件の資料だけで数える", async () => {
    const { db } = createFakeDb([
      ...filledSources(20, 100_000).map((s) => ({ ...s, projectId: "project-a2" })),
      ...filledSources(20, 100_000).map((s) => ({
        ...s,
        id: `b-${s.id}`,
        organizationId: "org-b",
        projectId: "project-b",
      })),
    ]);
    expect(await createSource(db, actorA, "project-a", input())).toEqual({ ok: true, id: "new-1" });
  });
});

describe("updateSource", () => {
  it("種類・名前・本文を変え、案件と createdById は変えない", async () => {
    const { db, fake, sources } = createFakeDb();
    expect(
      await updateSource(db, actorA, "source-1", input({ kind: "proposal", name: "改名", body: "新しい本文" })),
    ).toEqual({ ok: true, id: "source-1" });
    expect(sources.find((s) => s.id === "source-1")).toMatchObject({
      projectId: "project-a",
      kind: "proposal",
      name: "改名",
      body: "新しい本文",
      createdById: "user-1",
    });
    expect(fake.source.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { kind: "proposal", name: "改名", body: "新しい本文" } }),
    );
  });

  it("別の組織の資料・存在しない資料は not_found", async () => {
    const { db, fake } = createFakeDb();
    expect(await updateSource(db, actorA, "source-b", input())).toEqual({ ok: false, reason: "not_found" });
    expect(await updateSource(db, actorB, "source-1", input())).toEqual({ ok: false, reason: "not_found" });
    expect(await updateSource(db, actorA, "missing", input())).toEqual({ ok: false, reason: "not_found" });
    expect(fake.source.update).not.toHaveBeenCalled();
  });

  it("自分と同じ名前のままなら保存できる", async () => {
    const { db } = createFakeDb();
    expect(await updateSource(db, actorA, "source-1", input({ name: "議事録" }))).toEqual({
      ok: true,
      id: "source-1",
    });
  });

  it("同じ案件のほかの資料と同じ名前は duplicate（先の確認と P2002）", async () => {
    const { db, fake, sources } = createFakeDb();
    sources.push(sourceRow({ id: "source-2", name: "別の資料" }));
    expect(await updateSource(db, actorA, "source-1", input({ name: "別の資料" }))).toEqual({
      ok: false,
      reason: "duplicate",
      fieldErrors: { name: REGISTRATION_MESSAGES.duplicateSourceName },
    });

    fake.source.update.mockRejectedValueOnce(prismaError("P2002"));
    expect(await updateSource(db, actorA, "source-1", input({ name: "同時に付いた名前" }))).toEqual({
      ok: false,
      reason: "duplicate",
      fieldErrors: { name: REGISTRATION_MESSAGES.duplicateSourceName },
    });
  });

  it("20 件ある案件でも編集はできる", async () => {
    const { db } = createFakeDb(filledSources(20, 20));
    expect(await updateSource(db, actorA, "fill-0", input({ name: "資料 0" }))).toEqual({ ok: true, id: "fill-0" });
  });

  it("自分の古い本文を除いて合計を確かめる", async () => {
    // 合計 100,000 文字（fill-0 は 20,000 文字）
    const ok = createFakeDb(filledSources(5, 100_000));
    expect(await updateSource(ok.db, actorA, "fill-0", input({ name: "資料 0", body: "a".repeat(20_000) }))).toEqual({
      ok: true,
      id: "fill-0",
    });

    const over = createFakeDb([...filledSources(5, 99_999), sourceRow({ id: "short", name: "短い", body: "a" })]);
    expect(await updateSource(over.db, actorA, "short", input({ name: "短い", body: "ab" }))).toEqual({
      ok: false,
      reason: "project_source_limit",
      fieldErrors: { body: REGISTRATION_MESSAGES.projectSourcesTooLong(100_001) },
    });
    expect(over.fake.source.update).not.toHaveBeenCalled();
  });
});

describe("deleteSource", () => {
  it("削除し、移り先の案件の ID を返す", async () => {
    const { db, sources } = createFakeDb();
    expect(await deleteSource(db, "org-a", "source-1")).toEqual({ ok: true, projectId: "project-a" });
    expect(sources.map((s) => s.id)).toEqual(["source-b"]);
  });

  it("別の組織の資料・存在しない資料は not_found", async () => {
    const { db, fake, sources } = createFakeDb();
    expect(await deleteSource(db, "org-a", "source-b")).toEqual({ ok: false, reason: "not_found" });
    expect(await deleteSource(db, "org-b", "source-1")).toEqual({ ok: false, reason: "not_found" });
    expect(await deleteSource(db, "org-a", "missing")).toEqual({ ok: false, reason: "not_found" });
    expect(fake.source.delete).not.toHaveBeenCalled();
    expect(sources).toHaveLength(2);
  });
});
