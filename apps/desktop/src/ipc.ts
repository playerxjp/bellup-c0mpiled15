// main と preload の間の IPC。preload が渡す `window.bellup`（BellupBridge）の 1 メソッドに 1 チャンネルを対応させる。

import { isAllowedSender, type SenderFrame } from "./security";

export const IPC = {
  readClipboardText: "bellup:read-clipboard-text",
  writeClipboardText: "bellup:write-clipboard-text",
  hide: "bellup:hide",
  /** main → 画面。ショートカットでウィンドウが前面に出たとき */
  opened: "bellup:opened",
} as const;

export type IpcInvokeEvent = { readonly senderFrame: SenderFrame | null };

export type IpcMainLike = {
  handle(channel: string, listener: (event: IpcInvokeEvent, ...args: unknown[]) => unknown): void;
};

export type BridgeHandlers = {
  readClipboardText(): Promise<string>;
  writeClipboardText(text: string): Promise<void>;
  hide(): void;
};

export class ForbiddenSenderError extends Error {
  constructor() {
    super("bellup の画面以外からの呼び出しには応じません");
  }
}

/** 送り元のフレームの origin を確かめてから、それぞれの処理を呼ぶ */
export function registerBridgeHandlers(ipcMain: IpcMainLike, allowedOrigin: string, handlers: BridgeHandlers): void {
  const guard = (event: IpcInvokeEvent) => {
    if (!isAllowedSender(event.senderFrame, allowedOrigin)) throw new ForbiddenSenderError();
  };

  ipcMain.handle(IPC.readClipboardText, async (event) => {
    guard(event);
    return handlers.readClipboardText();
  });
  ipcMain.handle(IPC.writeClipboardText, async (event, text) => {
    guard(event);
    if (typeof text !== "string") throw new TypeError("text は文字列にしてください");
    await handlers.writeClipboardText(text);
  });
  ipcMain.handle(IPC.hide, async (event) => {
    guard(event);
    handlers.hide();
  });
}
