// biome-ignore-all lint/correctness/noUnusedFunctionParameters: シグネチャだけを決めた段階。実装するときにこの行を消す
// 実装は #37。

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
  throw new Error("not implemented");
}
