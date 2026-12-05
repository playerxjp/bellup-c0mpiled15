// メニューバー（トレイ）のメニュー。「開く」「ログイン画面を開く」「終了」と、ショートカットを登録できなかったときの知らせ。

import type { MenuItemConstructorOptions } from "electron";
import { OPEN_SHORTCUT } from "./shortcut";

export type TrayMenuOptions = {
  shortcut: string;
  shortcutRegistered: boolean;
  onOpen(): void;
  onOpenLogin(): void;
  onQuit(): void;
};

export function shortcutFailedMessage(shortcut: string): string {
  return `ショートカット ${shortcut} を登録できませんでした。ほかのアプリが使っていないか確かめてください`;
}

export function trayTooltip(options: Pick<TrayMenuOptions, "shortcut" | "shortcutRegistered">): string {
  return options.shortcutRegistered
    ? `bellup（${options.shortcut} で開く）`
    : `bellup: ${shortcutFailedMessage(options.shortcut)}`;
}

export function buildTrayMenuTemplate(options: TrayMenuOptions): MenuItemConstructorOptions[] {
  const items: MenuItemConstructorOptions[] = [];
  if (!options.shortcutRegistered) {
    items.push({ id: "shortcut-failed", label: shortcutFailedMessage(options.shortcut), enabled: false });
    items.push({ type: "separator" });
  }
  items.push(
    {
      id: "open",
      label: "開く",
      // 登録できたときだけショートカットを表示する（表示だけで、ここでは登録しない）
      ...(options.shortcutRegistered ? { accelerator: OPEN_SHORTCUT, registerAccelerator: false } : {}),
      click: () => options.onOpen(),
    },
    { id: "open-login", label: "ログイン画面を開く", click: () => options.onOpenLogin() },
    { type: "separator" },
    { id: "quit", label: "終了", click: () => options.onQuit() },
  );
  return items;
}
