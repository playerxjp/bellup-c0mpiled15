// biome-ignore-all lint/correctness/noUnusedFunctionParameters: シグネチャだけを決めた段階。実装するときにこの行を消す
import type { Db } from "./types";

// 実装は #33。

export type SessionForOrganization = {
  user: { id: string };
  session: { activeOrganizationId?: string | null };
};

/**
 * いまの組織を決める。セッションの `activeOrganizationId`（所属していれば）か、なければ最も古い所属。
 * 所属が 1 つもなければ null。
 */
export async function resolveActiveOrganizationId(db: Db, session: SessionForOrganization): Promise<string | null> {
  throw new Error("not implemented");
}
