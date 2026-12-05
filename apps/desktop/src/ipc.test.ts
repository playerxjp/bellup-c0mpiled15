import { describe, expect, it, vi } from "vitest";
import { ForbiddenSenderError, IPC, type IpcInvokeEvent, type IpcMainLike, registerBridgeHandlers } from "./ipc";

const origin = "https://bellup.example.com";

function setup() {
  const handlers = new Map<string, (event: IpcInvokeEvent, ...args: unknown[]) => unknown>();
  const ipcMain: IpcMainLike = { handle: (channel, listener) => handlers.set(channel, listener) };
  const bridge = {
    readClipboardText: vi.fn(async () => "クリップボードの文"),
    writeClipboardText: vi.fn(async (_text: string) => {}),
    hide: vi.fn(),
  };
  registerBridgeHandlers(ipcMain, origin, bridge);
  const call = (channel: string, url: string, ...args: unknown[]) => {
    const handler = handlers.get(channel);
    if (!handler) throw new Error(`no handler: ${channel}`);
    return handler({ senderFrame: { url, parent: null } }, ...args);
  };
  return { handlers, bridge, call };
}

describe("registerBridgeHandlers", () => {
  it("画面から呼べる 3 つのチャンネルだけを登録する", () => {
    const { handlers } = setup();
    expect([...handlers.keys()].sort()).toEqual([IPC.hide, IPC.readClipboardText, IPC.writeClipboardText].sort());
  });

  it("設定した origin の画面からの呼び出しに応じる", async () => {
    const { bridge, call } = setup();
    await expect(call(IPC.readClipboardText, `${origin}/reply`)).resolves.toBe("クリップボードの文");
    await call(IPC.writeClipboardText, `${origin}/reply`, "返信案");
    expect(bridge.writeClipboardText).toHaveBeenCalledWith("返信案");
    await call(IPC.hide, `${origin}/reply`);
    expect(bridge.hide).toHaveBeenCalled();
  });

  it.each([IPC.readClipboardText, IPC.writeClipboardText, IPC.hide])(
    "%s: ほかの origin からの呼び出しには応じない",
    async (channel) => {
      const { bridge, call } = setup();
      await expect(call(channel, "https://evil.example.com/", "x")).rejects.toThrow(ForbiddenSenderError);
      expect(bridge.readClipboardText).not.toHaveBeenCalled();
      expect(bridge.writeClipboardText).not.toHaveBeenCalled();
      expect(bridge.hide).not.toHaveBeenCalled();
    },
  );

  it("送り元のフレームが分からない呼び出しには応じない", async () => {
    const { handlers, bridge } = setup();
    await expect(handlers.get(IPC.readClipboardText)?.({ senderFrame: null })).rejects.toThrow(ForbiddenSenderError);
    expect(bridge.readClipboardText).not.toHaveBeenCalled();
  });

  it("文字列でない値はクリップボードに書かない", async () => {
    const { bridge, call } = setup();
    await expect(call(IPC.writeClipboardText, `${origin}/reply`, { text: "x" })).rejects.toThrow(TypeError);
    expect(bridge.writeClipboardText).not.toHaveBeenCalled();
  });
});
