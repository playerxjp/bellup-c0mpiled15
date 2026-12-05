// biome-ignore-all lint/correctness/noUnusedFunctionParameters: シグネチャだけを決めた段階。実装するときにこの行を消す
import type { Db, MatchCandidates } from "./types";

// 実装は #33。

export type MatchableContact = {
  id: string;
  name: string;
  /** 小文字にそろえて保存されている */
  email: string | null;
};

/**
 * 返信対象に含まれる相手を決まった規則で選ぶ（純粋な関数）。
 * 1. メールアドレスで照合（大文字・小文字は区別しない）
 * 2. 見つからなければ、名前（空白を除いて比べる）が返信対象に含まれるかで照合
 * 3. 複数一致したら、返信対象の中で最初に現れる相手
 * 一致しなければ null。
 */
export function findMatchedContact<T extends MatchableContact>(text: string, contacts: readonly T[]): T | null {
  throw new Error("not implemented");
}

/**
 * 組織の相手から返信対象の相手を照合し、その相手の案件と資料を読み込む。`organizationId` の組織のものだけを使う。
 * 一致する相手がいない、またはその相手に案件がなければ null。
 */
export async function loadMatchCandidates(
  db: Db,
  organizationId: string,
  text: string,
): Promise<MatchCandidates | null> {
  throw new Error("not implemented");
}
