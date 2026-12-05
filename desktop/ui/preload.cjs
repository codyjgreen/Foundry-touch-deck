// The status window's only door to the app: read state, run a named action, hear about changes.
const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("ftd", {
  act: (name, arg) => ipcRenderer.invoke("action", name, arg),
  onState: (fn) => ipcRenderer.on("state", (_e, s) => fn(s)),
});
