// sandbox の preload。`window.bellup` に BellupBridge だけを渡す（ipcRenderer そのものは渡さない）。

import { contextBridge, ipcRenderer } from "electron";
import { createBridge } from "./bridge";

contextBridge.exposeInMainWorld("bellup", createBridge(ipcRenderer));
