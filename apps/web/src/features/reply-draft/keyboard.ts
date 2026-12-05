// 生成のショートカット（docs/designdoc/reply-draft.md の「画面」）。
// ⌘Enter（macOS）・Ctrl+Enter（それ以外）で生成する。Enter だけは改行。日本語変換中のキー操作では生成しない。

/** React の `KeyboardEvent` からは `isComposing` に `event.nativeEvent.isComposing` を渡す */
export type ShortcutKeyEvent = {
  key: string;
  metaKey: boolean;
  ctrlKey: boolean;
  isComposing: boolean;
};

export type KeyboardPlatform = "mac" | "other";

/** ⌘Enter（macOS）・Ctrl+Enter（それ以外）なら true。Enter だけ・日本語変換中は false */
export function isGenerateShortcut(event: ShortcutKeyEvent, platform: KeyboardPlatform): boolean {
  if (event.isComposing) return false;
  if (event.key !== "Enter") return false;
  return platform === "mac" ? event.metaKey : event.ctrlKey;
}

/** `navigator.platform`（または `navigator.userAgentData.platform`）から決める */
export function detectKeyboardPlatform(platform: string | undefined): KeyboardPlatform {
  return platform && /mac|iphone|ipad|ipod/i.test(platform) ? "mac" : "other";
}
