import { beforeEach, describe, expect, it, vi } from "vitest";
import { IPC } from "./ipc";

const mocks = vi.hoisted(() => {
  const listeners = new Map<string, Set<(...args: unknown[]) => void>>();
  return {
    listeners,
    exposeInMainWorld: vi.fn(),
    ipcRenderer: {
      invoke: vi.fn(async (_channel: string, ..._args: unknown[]): Promise<unknown> => undefined),
      on: vi.fn((channel: string, listener: (...args: unknown[]) => void) => {
        if (!listeners.has(channel)) listeners.set(channel, new Set());
        listeners.get(channel)?.add(listener);
      }),
      removeListener: vi.fn((channel: string, listener: (...args: unknown[]) => void) => {
        listeners.get(channel)?.delete(listener);
      }),
    },
  };
});

vi.mock("electron", () => ({
  contextBridge: { exposeInMainWorld: mocks.exposeInMainWorld },
  ipcRenderer: mocks.ipcRenderer,
}));

async function loadExposed() {
  vi.resetModules();
  mocks.exposeInMainWorld.mockClear();
  await import("./preload");
  expect(mocks.exposeInMainWorld).toHaveBeenCalledTimes(1);
  const [key, api] = mocks.exposeInMainWorld.mock.calls[0] as [string, Record<string, unknown>];
  return { key, api };
}

describe("preload", () => {
  beforeEach(() => {
    mocks.listeners.clear();
    mocks.ipcRenderer.invoke.mockClear();
  });

  it("window.bellup に BellupBridge の 4 つのメソッドだけを渡す", async () => {
    const { key, api } = await loadExposed();
    expect(key).toBe("bellup");
    expect(Object.keys(api).sort()).toEqual(["hide", "onOpened", "readClipboardText", "writeClipboardText"]);
    for (const value of Object.values(api)) expect(typeof value).toBe("function");
    // ipcRenderer そのものは渡さない
    expect(Object.values(api)).not.toContain(mocks.ipcRenderer);
  });

  it("クリップボードの読み書きと hide を main に頼む", async () => {
    const { api } = await loadExposed();
    mocks.ipcRenderer.invoke.mockResolvedValueOnce("コピーした文");
    await expect((api.readClipboardText as () => Promise<string>)()).resolves.toBe("コピーした文");
    expect(mocks.ipcRenderer.invoke).toHaveBeenLastCalledWith(IPC.readClipboardText);

    await (api.writeClipboardText as (text: string) => Promise<void>)("返信案");
    expect(mocks.ipcRenderer.invoke).toHaveBeenLastCalledWith(IPC.writeClipboardText, "返信案");

    await (api.hide as () => Promise<void>)();
    expect(mocks.ipcRenderer.invoke).toHaveBeenLastCalledWith(IPC.hide);
  });

  it("onOpened は IPC のイベントを渡さずに通知し、解除できる", async () => {
    const { api } = await loadExposed();
    const listener = vi.fn();
    const off = (api.onOpened as (listener: (...args: unknown[]) => void) => () => void)(listener);

    for (const l of mocks.listeners.get(IPC.opened) ?? []) l({ sender: "ipc event" });
    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener).toHaveBeenCalledWith();

    off();
    expect(mocks.listeners.get(IPC.opened)?.size).toBe(0);
  });
});
