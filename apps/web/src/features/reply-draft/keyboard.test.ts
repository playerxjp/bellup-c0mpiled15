import { describe, expect, it } from "vitest";
import { detectKeyboardPlatform, isGenerateShortcut, type ShortcutKeyEvent } from "./keyboard";

const key = (overrides: Partial<ShortcutKeyEvent>): ShortcutKeyEvent => ({
  key: "Enter",
  metaKey: false,
  ctrlKey: false,
  isComposing: false,
  ...overrides,
});

describe("isGenerateShortcut", () => {
  it("macOS では ⌘Enter で生成する", () => {
    expect(isGenerateShortcut(key({ metaKey: true }), "mac")).toBe(true);
  });

  it("macOS 以外では Ctrl+Enter で生成する", () => {
    expect(isGenerateShortcut(key({ ctrlKey: true }), "other")).toBe(true);
  });

  it("Enter だけでは生成しない（改行）", () => {
    expect(isGenerateShortcut(key({}), "mac")).toBe(false);
    expect(isGenerateShortcut(key({}), "other")).toBe(false);
  });

  it("日本語変換中（isComposing）は ⌘Enter・Ctrl+Enter でも生成しない", () => {
    expect(isGenerateShortcut(key({ metaKey: true, isComposing: true }), "mac")).toBe(false);
    expect(isGenerateShortcut(key({ ctrlKey: true, isComposing: true }), "other")).toBe(false);
  });

  it("プラットフォームと違う修飾キーでは生成しない", () => {
    expect(isGenerateShortcut(key({ ctrlKey: true }), "mac")).toBe(false);
    expect(isGenerateShortcut(key({ metaKey: true }), "other")).toBe(false);
  });

  it("Enter 以外のキーでは生成しない", () => {
    expect(isGenerateShortcut(key({ key: "a", metaKey: true }), "mac")).toBe(false);
    expect(isGenerateShortcut(key({ key: "a", ctrlKey: true }), "other")).toBe(false);
  });
});

describe("detectKeyboardPlatform", () => {
  it("Mac・iPhone・iPad は mac、それ以外と不明は other", () => {
    expect(detectKeyboardPlatform("MacIntel")).toBe("mac");
    expect(detectKeyboardPlatform("macOS")).toBe("mac");
    expect(detectKeyboardPlatform("iPad")).toBe("mac");
    expect(detectKeyboardPlatform("Win32")).toBe("other");
    expect(detectKeyboardPlatform("Linux x86_64")).toBe("other");
    expect(detectKeyboardPlatform(undefined)).toBe("other");
  });
});
