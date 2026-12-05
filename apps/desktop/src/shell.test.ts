import { describe, expect, it, vi } from "vitest";
import { OPEN_SHORTCUT, registerOpenShortcut, shortcutLabel } from "./shortcut";
import { buildTrayMenuTemplate, trayTooltip } from "./tray";

describe("registerOpenShortcut", () => {
  it("⌘⇧B（Windows は Ctrl+Shift+B）を登録する", () => {
    const register = vi.fn(() => true);
    const onPress = vi.fn();
    expect(registerOpenShortcut({ register }, onPress)).toBe(true);
    expect(register).toHaveBeenCalledWith("CommandOrControl+Shift+B", onPress);
    expect(OPEN_SHORTCUT).toBe("CommandOrControl+Shift+B");
  });

  it("登録できない・例外のときは false を返す", () => {
    expect(registerOpenShortcut({ register: () => false }, () => {})).toBe(false);
    expect(
      registerOpenShortcut(
        {
          register: () => {
            throw new Error("conflict");
          },
        },
        () => {},
      ),
    ).toBe(false);
  });

  it("OS ごとの表示", () => {
    expect(shortcutLabel("darwin")).toBe("⌘⇧B");
    expect(shortcutLabel("win32")).toBe("Ctrl+Shift+B");
  });
});

describe("buildTrayMenuTemplate", () => {
  const handlers = () => ({ onOpen: vi.fn(), onOpenLogin: vi.fn(), onQuit: vi.fn() });

  it("「開く」「ログイン画面を開く」「終了」があり、それぞれの処理を呼ぶ", () => {
    const h = handlers();
    const items = buildTrayMenuTemplate({ shortcut: "⌘⇧B", shortcutRegistered: true, ...h });
    const labels = items.filter((i) => i.type !== "separator").map((i) => i.label);
    expect(labels).toEqual(["開く", "ログイン画面を開く", "終了"]);

    const click = (id: string) => (items.find((i) => i.id === id)?.click as (() => void) | undefined)?.call(undefined);
    click("open");
    click("open-login");
    click("quit");
    expect(h.onOpen).toHaveBeenCalledTimes(1);
    expect(h.onOpenLogin).toHaveBeenCalledTimes(1);
    expect(h.onQuit).toHaveBeenCalledTimes(1);
  });

  it("ショートカットを登録できなかったら、メニューの先頭とツールチップで知らせる", () => {
    const items = buildTrayMenuTemplate({ shortcut: "⌘⇧B", shortcutRegistered: false, ...handlers() });
    expect(items[0]).toMatchObject({ id: "shortcut-failed", enabled: false });
    expect(items[0]?.label).toContain("⌘⇧B を登録できませんでした");
    expect(items.find((i) => i.id === "open")?.accelerator).toBeUndefined();
    expect(trayTooltip({ shortcut: "⌘⇧B", shortcutRegistered: false })).toContain("登録できませんでした");
  });

  it("登録できたときは知らせを出さない", () => {
    const items = buildTrayMenuTemplate({ shortcut: "⌘⇧B", shortcutRegistered: true, ...handlers() });
    expect(items.some((i) => i.id === "shortcut-failed")).toBe(false);
    expect(trayTooltip({ shortcut: "⌘⇧B", shortcutRegistered: true })).toBe("bellup（⌘⇧B で開く）");
  });
});
