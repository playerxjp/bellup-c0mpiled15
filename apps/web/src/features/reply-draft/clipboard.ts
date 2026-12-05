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
 * 空白だけの文も空として扱う（返信対象としては入力が不正になるため）。
 */
export function shouldLoadClipboard({ clipboard, currentTarget, lastCopied }: ClipboardState): boolean {
  if (clipboard.trim() === "") return false;
  if (lastCopied !== null && clipboard === lastCopied) return false;
  if (clipboard === currentTarget) return false;
  return true;
}
