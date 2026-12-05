// グローバルショートカット（macOS は ⌘⇧B、Windows は Ctrl+Shift+B）。

export const OPEN_SHORTCUT = "CommandOrControl+Shift+B";

export type GlobalShortcutLike = {
  register(accelerator: string, callback: () => void): boolean;
};

/** 登録できたら true。ほかのアプリが使っているなどで登録できなければ false */
export function registerOpenShortcut(globalShortcut: GlobalShortcutLike, onPress: () => void): boolean {
  try {
    return globalShortcut.register(OPEN_SHORTCUT, onPress);
  } catch {
    return false;
  }
}

export function shortcutLabel(platform: NodeJS.Platform): string {
  return platform === "darwin" ? "⌘⇧B" : "Ctrl+Shift+B";
}
