import { describe, expect, it, vi } from "vitest";
import {
  createWebPreferences,
  type GuardableWebContents,
  guardWebContents,
  isAllowedNavigation,
  isAllowedSender,
  shouldOpenExternally,
} from "./security";

const origin = "https://bellup.example.com";

describe("createWebPreferences", () => {
  it("contextIsolation・sandbox を有効にし、nodeIntegration を無効にする", () => {
    const prefs = createWebPreferences("/app/dist/preload.cjs");
    expect(prefs).toMatchObject({
      preload: "/app/dist/preload.cjs",
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      nodeIntegrationInSubFrames: false,
      nodeIntegrationInWorker: false,
      webSecurity: true,
      webviewTag: false,
    });
  });
});

describe("isAllowedNavigation", () => {
  it.each([
    [`${origin}/reply`, true],
    [`${origin}/login?next=/reply`, true],
    ["https://evil.example.com/reply", false],
    ["https://bellup.example.com.evil.example/reply", false],
    ["http://bellup.example.com/reply", false],
    ["https://bellup.example.com:8443/reply", false],
    ["file:///etc/passwd", false],
    ["javascript:alert(1)", false],
    ["not a url", false],
  ])("%s → %s", (url, expected) => {
    expect(isAllowedNavigation(url, origin)).toBe(expected);
  });
});

describe("shouldOpenExternally", () => {
  it.each([
    ["https://example.com/help", true],
    ["http://example.com", true],
    ["file:///Applications", false],
    ["smb://server/share", false],
    ["javascript:alert(1)", false],
  ])("%s → %s", (url, expected) => {
    expect(shouldOpenExternally(url)).toBe(expected);
  });
});

describe("isAllowedSender", () => {
  it("設定した origin のトップレベルのフレームにだけ応じる", () => {
    expect(isAllowedSender({ url: `${origin}/reply`, parent: null }, origin)).toBe(true);
  });

  it("ほかの origin のフレームには応じない", () => {
    expect(isAllowedSender({ url: "https://evil.example.com/", parent: null }, origin)).toBe(false);
  });

  it("同じ origin でも iframe には応じない", () => {
    expect(isAllowedSender({ url: `${origin}/reply`, parent: {} }, origin)).toBe(false);
  });

  it("フレームが分からないときは応じない", () => {
    expect(isAllowedSender(null, origin)).toBe(false);
    expect(isAllowedSender(undefined, origin)).toBe(false);
    expect(isAllowedSender({ url: "about:blank", parent: null }, origin)).toBe(false);
  });
});

describe("guardWebContents", () => {
  function setup() {
    const listeners = new Map<string, (event: { url: string; preventDefault(): void }) => void>();
    let windowOpenHandler: ((details: { url: string }) => { action: "deny" }) | undefined;
    const contents = {
      on: (event: string, listener: (event: { url: string; preventDefault(): void }) => void) => {
        listeners.set(event, listener);
      },
      setWindowOpenHandler: (handler: (details: { url: string }) => { action: "deny" }) => {
        windowOpenHandler = handler;
      },
    } as GuardableWebContents;
    const openExternal = vi.fn();
    guardWebContents(contents, origin, openExternal);
    const fire = (name: string, url: string) => {
      const preventDefault = vi.fn();
      listeners.get(name)?.({ url, preventDefault });
      return preventDefault;
    };
    return { fire, openExternal, windowOpen: (url: string) => windowOpenHandler?.({ url }) };
  }

  it("ほかの origin への移動とリダイレクトを止める", () => {
    const { fire } = setup();
    expect(fire("will-navigate", "https://evil.example.com/")).toHaveBeenCalled();
    expect(fire("will-redirect", "https://evil.example.com/")).toHaveBeenCalled();
  });

  it("同じ origin への移動は止めない", () => {
    const { fire } = setup();
    expect(fire("will-navigate", `${origin}/login?next=/reply`)).not.toHaveBeenCalled();
    expect(fire("will-redirect", `${origin}/reply`)).not.toHaveBeenCalled();
  });

  it("webview を付けさせない", () => {
    const { fire } = setup();
    expect(fire("will-attach-webview", "")).toHaveBeenCalled();
  });

  it("新しいウィンドウは開かず、http(s) なら外部ブラウザーで開く", () => {
    const { windowOpen, openExternal } = setup();
    expect(windowOpen("https://example.com/help")).toEqual({ action: "deny" });
    expect(openExternal).toHaveBeenCalledWith("https://example.com/help");

    openExternal.mockClear();
    expect(windowOpen("file:///etc/passwd")).toEqual({ action: "deny" });
    expect(openExternal).not.toHaveBeenCalled();
  });
});
