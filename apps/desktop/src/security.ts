// BrowserWindow の安全のための設定（docs/designdoc/reply-draft.md「デスクトップアプリ」）。
// - contextIsolation・sandbox・nodeIntegration: false
// - 設定した origin 以外へは移動させない（will-navigate で止め、新しいウィンドウは外部ブラウザーで開く）
// - IPC は送り元のフレームの origin を確かめてから応じる

import type { WebPreferences } from "electron";

export function createWebPreferences(preloadPath: string): WebPreferences {
  return {
    preload: preloadPath,
    contextIsolation: true,
    sandbox: true,
    nodeIntegration: false,
    nodeIntegrationInSubFrames: false,
    nodeIntegrationInWorker: false,
    webSecurity: true,
    allowRunningInsecureContent: false,
    webviewTag: false,
    spellcheck: false,
  };
}

function originOf(url: string): string | null {
  try {
    const origin = new URL(url).origin;
    // file: や data: などは origin が "null" になる
    return origin === "null" ? null : origin;
  } catch {
    return null;
  }
}

/** 設定した bellup の origin と同じ URL へだけ移動させる */
export function isAllowedNavigation(url: string, allowedOrigin: string): boolean {
  return originOf(url) === allowedOrigin;
}

/** 新しいウィンドウを開こうとしたときに、外部ブラウザーで開いてよい URL か（http(s) だけ） */
export function shouldOpenExternally(url: string): boolean {
  try {
    const { protocol } = new URL(url);
    return protocol === "https:" || protocol === "http:";
  } catch {
    return false;
  }
}

/** IPC の送り元として見るフレームの形（Electron の WebFrameMain の一部） */
export type SenderFrame = {
  readonly url: string;
  readonly parent: unknown;
};

/** 送り元が、設定した origin のトップレベルのフレームか */
export function isAllowedSender(frame: SenderFrame | null | undefined, allowedOrigin: string): boolean {
  if (!frame) return false;
  // iframe からの呼び出しには応じない
  if (frame.parent !== null) return false;
  return originOf(frame.url) === allowedOrigin;
}

/** BrowserWindow の webContents に掛ける制限（テストのため、必要な部分だけの形で受け取る） */
export type GuardableWebContents = {
  on(
    event: "will-navigate" | "will-redirect",
    listener: (event: { url: string; preventDefault(): void }) => void,
  ): void;
  on(event: "will-attach-webview", listener: (event: { preventDefault(): void }) => void): void;
  setWindowOpenHandler(handler: (details: { url: string }) => { action: "deny" }): void;
};

export function guardWebContents(
  contents: GuardableWebContents,
  allowedOrigin: string,
  openExternal: (url: string) => void,
): void {
  const blockOtherOrigins = (event: { url: string; preventDefault(): void }) => {
    if (!isAllowedNavigation(event.url, allowedOrigin)) event.preventDefault();
  };
  contents.on("will-navigate", blockOtherOrigins);
  contents.on("will-redirect", blockOtherOrigins);
  contents.on("will-attach-webview", (event) => event.preventDefault());
  contents.setWindowOpenHandler(({ url }) => {
    if (shouldOpenExternally(url)) openExternal(url);
    return { action: "deny" };
  });
}
