// Electron の main プロセス。Next.js の返信画面（/reply）を開く薄いシェル（docs/designdoc/reply-draft.md「デスクトップアプリ」）。

import path from "node:path";
import {
  app,
  BrowserWindow,
  clipboard,
  globalShortcut,
  ipcMain,
  Menu,
  nativeImage,
  session,
  shell,
  Tray,
} from "electron";
import { LOGIN_PATH, pageUrl, parseAppUrl, REPLY_PATH } from "./config";
import { IPC, registerBridgeHandlers } from "./ipc";
import { createWebPreferences, guardWebContents } from "./security";
import { registerOpenShortcut, shortcutLabel } from "./shortcut";
import { buildTrayMenuTemplate, shortcutFailedMessage, trayTooltip } from "./tray";

// esbuild の define でビルド時に埋め込む（scripts/build.mjs）
declare const __BELLUP_URL__: string;

const appUrl = parseAppUrl(__BELLUP_URL__);
const allowedOrigin = appUrl.origin;

let mainWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let quitting = false;

function createWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 720,
    height: 800,
    show: false,
    title: "bellup",
    alwaysOnTop: true,
    fullscreenable: false,
    webPreferences: createWebPreferences(path.join(__dirname, "preload.cjs")),
  });

  // 前面のアプリ（フルスクリーンを含む）の上に、どのデスクトップでも出す
  win.setAlwaysOnTop(true, "floating");
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });

  guardWebContents(win.webContents, allowedOrigin, (url) => {
    void shell.openExternal(url);
  });

  // 閉じても終了せず、トレイに残す
  win.on("close", (event) => {
    if (quitting) return;
    event.preventDefault();
    hideWindow();
  });
  win.on("closed", () => {
    mainWindow = null;
  });

  void win.loadURL(pageUrl(appUrl, REPLY_PATH));
  return win;
}

function getWindow(): BrowserWindow {
  if (!mainWindow || mainWindow.isDestroyed()) mainWindow = createWindow();
  return mainWindow;
}

/** ウィンドウを前面に出し、画面に `onOpened` を知らせる */
function openWindow(): void {
  const win = getWindow();
  const notify = () => win.webContents.send(IPC.opened);
  if (process.platform === "darwin") app.focus({ steal: true });
  win.show();
  win.focus();
  if (win.webContents.isLoading()) {
    win.webContents.once("did-finish-load", notify);
  } else {
    notify();
  }
}

function openLogin(): void {
  const win = getWindow();
  void win.loadURL(pageUrl(appUrl, LOGIN_PATH));
  win.show();
  win.focus();
}

function hideWindow(): void {
  mainWindow?.hide();
  // macOS では直前のアプリに前面を戻す
  if (process.platform === "darwin") app.hide();
}

function createTray(shortcutRegistered: boolean): Tray {
  const icon = nativeImage.createFromPath(path.join(__dirname, "..", "assets", "trayTemplate.png"));
  icon.setTemplateImage(true);
  const shortcut = shortcutLabel(process.platform);
  const t = new Tray(icon);
  t.setToolTip(trayTooltip({ shortcut, shortcutRegistered }));
  t.setContextMenu(
    Menu.buildFromTemplate(
      buildTrayMenuTemplate({
        shortcut,
        shortcutRegistered,
        onOpen: openWindow,
        onOpenLogin: openLogin,
        onQuit: () => app.quit(),
      }),
    ),
  );
  if (!shortcutRegistered) {
    // メニューバーに印を出して気付けるようにする（macOS）。Windows は通知の吹き出しを出す
    if (process.platform === "darwin") t.setTitle("!");
    if (process.platform === "win32") t.displayBalloon({ title: "bellup", content: shortcutFailedMessage(shortcut) });
  }
  return t;
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", openWindow);

  app.whenReady().then(() => {
    // メニューバーに常駐し、Dock には出さない
    if (process.platform === "darwin") app.dock?.hide();

    // 画面から OS の権限（カメラ・通知など）は求めない。クリップボードは window.bellup を通す
    session.defaultSession.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
    session.defaultSession.setPermissionCheckHandler(() => false);

    registerBridgeHandlers(ipcMain, allowedOrigin, {
      readClipboardText: () => clipboard.readText(),
      writeClipboardText: (text) => clipboard.writeText(text),
      hide: hideWindow,
    });

    mainWindow = createWindow();
    const shortcutRegistered = registerOpenShortcut(globalShortcut, openWindow);
    tray = createTray(shortcutRegistered);
    if (!shortcutRegistered) mainWindow.once("ready-to-show", () => mainWindow?.show());
  });

  app.on("activate", openWindow);
  app.on("before-quit", () => {
    quitting = true;
  });
  app.on("will-quit", () => {
    globalShortcut.unregisterAll();
    tray?.destroy();
  });
  // ウィンドウを閉じてもトレイに残す
  app.on("window-all-closed", () => {});
}
