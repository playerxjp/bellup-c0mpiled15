// preload が `window.bellup` に渡すもの。型は Web 側の取り決め（apps/web/src/features/reply-draft/bridge.ts）をそのまま使う。

import type { BellupBridge } from "../../web/src/features/reply-draft/bridge";
import { IPC } from "./ipc";

export type { BellupBridge };

/** preload で使う ipcRenderer の一部 */
export type IpcRendererLike = {
  invoke(channel: string, ...args: unknown[]): Promise<unknown>;
  on(channel: string, listener: (...args: unknown[]) => void): unknown;
  removeListener(channel: string, listener: (...args: unknown[]) => void): unknown;
};

export function createBridge(ipcRenderer: IpcRendererLike): BellupBridge {
  return {
    async readClipboardText() {
      const text = await ipcRenderer.invoke(IPC.readClipboardText);
      return typeof text === "string" ? text : "";
    },
    async writeClipboardText(text) {
      await ipcRenderer.invoke(IPC.writeClipboardText, text);
    },
    onOpened(listener) {
      // IPC のイベント（送り元の情報を含む）は画面に渡さない
      const wrapped = () => listener();
      ipcRenderer.on(IPC.opened, wrapped);
      return () => {
        ipcRenderer.removeListener(IPC.opened, wrapped);
      };
    },
    async hide() {
      await ipcRenderer.invoke(IPC.hide);
    },
  } satisfies BellupBridge;
}
