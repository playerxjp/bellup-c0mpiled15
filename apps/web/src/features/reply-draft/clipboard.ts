// biome-ignore-all lint/correctness/noUnusedFunctionParameters: シグネチャだけを決めた段階。実装するときにこの行を消す
// 実装は #33。

export type ClipboardState = {
  /** いまのクリップボードの文 */
  clipboard: string;
  /** いまの返信対象 */
  currentTarget: string;
  /** bellup が最後にコピーした返信案。まだなければ null */
  lastCopied: string | null;
};

/**
 * ウィンドウを開いたときに、クリップボードの文で返信対象を置き換えるか。
 * 空・最後にコピーした返信案と同じ・いまの返信対象と同じ なら false。
 */
export function shouldLoadClipboard(state: ClipboardState): boolean {
  throw new Error("not implemented");
}
