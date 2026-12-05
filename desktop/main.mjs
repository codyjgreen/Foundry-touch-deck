// Foundry Touch Deck, installed edition: runs the relay in the background with a tray icon, a small status
// window, start-at-login, and updates that download by themselves but only install when you say so.
// The portable zips run the very same relay code (relay/src/start.js) from a console window instead.
import { app, BrowserWindow, Tray, Menu, nativeImage, shell, clipboard, ipcMain, Notification, dialog } from "electron";
import path from "node:path";
import fs from "node:fs";
import os from "node:os";
import { fileURLToPath, pathToFileURL } from "node:url";
import QRCode from "qrcode";
import updaterPkg from "electron-updater";

const { autoUpdater } = updaterPkg;
const HERE = path.dirname(fileURLToPath(import.meta.url));
const APP_ID = "com.foundrytouchdeck.app";
const START_HIDDEN = process.argv.includes("--hidden");
const IS_WIN = process.platform === "win32";

// Same settings folder as the portable relay, so PIN, pairing and layouts carry over both ways.
const DATA_DIR = IS_WIN
  ? path.join(app.getPath("appData"), "FoundryTouchDeck")
  : path.join(process.env.XDG_CONFIG_HOME || path.join(os.homedir(), ".config"), "foundry-touch-deck");
process.env.FTD_DATA_DIR = DATA_DIR;
fs.mkdirSync(DATA_DIR, { recursive: true });

// Packaged: relay/ and module/ sit inside the app. Running from the repo: they're next to desktop/.
const RELAY_START = app.isPackaged ? path.join(app.getAppPath(), "relay", "src", "start.js") : path.join(HERE, "..", "relay", "src", "start.js");
const ICON = path.join(HERE, "build", "icon.png");

// ---- small log file (for "it didn't start" reports) ----------------------------------------------
const LOG = path.join(DATA_DIR, "desktop.log");
try { if (fs.statSync(LOG).size > 512_000) fs.renameSync(LOG, LOG + ".old"); } catch { /* none yet */ }
function log(...a) {
  const line = `${new Date().toISOString()} ${a.map((x) => (x instanceof Error ? x.stack : typeof x === "string" ? x : JSON.stringify(x))).join(" ")}\n`;
  try { fs.appendFileSync(LOG, line); } catch { /* read-only? ignore */ }
}

// ---- preferences (desktop-only; the relay's own settings stay in config.json) --------------------
const PREFS_FILE = path.join(DATA_DIR, "desktop.json");
const prefs = (() => { try { return { beta: false, ...JSON.parse(fs.readFileSync(PREFS_FILE, "utf8")) }; } catch { return { beta: false }; } })();
const savePrefs = () => fs.writeFileSync(PREFS_FILE, JSON.stringify(prefs, null, 2));

// ---- one copy only ------------------------------------------------------------------------------
// A second launch (Start menu while it's already in the tray) just brings the running copy's window forward.
// app.exit, not app.quit: quit lets this copy carry on starting (its own window, relay attempt and updater).
const GOT_LOCK = app.requestSingleInstanceLock();
if (!GOT_LOCK) app.exit(0);
app.on("second-instance", () => showWindow());
if (IS_WIN) app.setAppUserModelId(APP_ID);

// ---- relay --------------------------------------------------------------------------------------
let relay = null;
let relayError = null; // { code, message }
let qr = null;
async function startRelay() {
  relayError = null;
  try {
    const { startRelay } = await import(pathToFileURL(RELAY_START).href);
    relay = await startRelay();
    qr = relay.urls[0] ? await QRCode.toDataURL(relay.urls[0], { margin: 1, width: 240 }) : null;
    log("relay listening on", relay.cfg.port);
  } catch (e) {
    relay = null;
    relayError = { code: e.code ?? "ERROR", message: e.message };
    log("relay failed", e);
  }
  push();
}
async function stopRelay() {
  if (!relay) return;
  const r = relay;
  relay = null;
  await r.close().catch((e) => log("relay close", e));
}

// ---- updates: download quietly, install only when asked ------------------------------------------
let update = { state: app.isPackaged ? "idle" : "dev" };
let installing = false; // idle|checking|none|downloading|ready|error|dev
function setUpdate(u) { update = { ...update, ...u }; push(); }
function setupUpdates() {
  if (!app.isPackaged) return;
  autoUpdater.logger = { info: (m) => log("update:", m), warn: (m) => log("update warn:", m), error: (m) => log("update error:", m), debug: () => {} };
  autoUpdater.autoDownload = true;
  autoUpdater.disableWebInstaller = true;
  autoUpdater.autoInstallOnAppQuit = false; // "ask first": never install behind your back
  autoUpdater.allowPrerelease = !!prefs.beta;
  autoUpdater.on("checking-for-update", () => setUpdate({ state: "checking", error: null }));
  autoUpdater.on("update-not-available", () => setUpdate({ state: "none", checkedAt: Date.now() }));
  autoUpdater.on("update-available", (i) => setUpdate({ state: "downloading", version: i.version, percent: 0 }));
  autoUpdater.on("download-progress", (p) => setUpdate({ state: "downloading", percent: Math.round(p.percent) }));
  autoUpdater.on("update-downloaded", (i) => {
    setUpdate({ state: "ready", version: i.version, notes: typeof i.releaseNotes === "string" ? stripHtml(i.releaseNotes).slice(0, 600) : null });
    if (Notification.isSupported()) {
      const n = new Notification({ title: "Foundry Touch Deck update ready", body: `Version ${i.version} is downloaded. Choose "Restart and update" in this window or "Restart to update" in the tray when it suits you.`, icon: ICON });
      n.on("click", () => showWindow());
      n.show();
    }
  });
  autoUpdater.on("error", (e) => setUpdate({ state: "error", error: friendlyUpdateError(e) }));
  const check = () => autoUpdater.checkForUpdates().catch((e) => log("check failed", e));
  setTimeout(check, 10_000);
  setInterval(check, 6 * 60 * 60 * 1000).unref();
}
const stripHtml = (s) => s.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
function friendlyUpdateError(e) {
  const m = String(e?.message ?? e);
  if (/ENOTFOUND|ECONNREFUSED|ETIMEDOUT|net::/i.test(m)) return "Couldn't reach GitHub to check for updates. It'll try again later.";
  if (/APPIMAGE/i.test(m)) return "Updates only work when running the .AppImage file itself.";
  if (/latest(-linux)?\.yml/i.test(m) && /404/.test(m)) return "The newest release doesn't include an installer update yet. It'll check again later.";
  return m.split("\n")[0].slice(0, 200);
}
/** Only ever called from the "Restart and update" button or tray item. */
async function installUpdate() {
  if (update.state !== "ready" || installing) return;
  installing = true;
  log("installing", update.version);
  await stopRelay();
  quitting = true;
  // Windows: silent per-user install, then start again. Linux AppImage: replaces the file and restarts.
  autoUpdater.quitAndInstall(true, true);
}

// ---- start at login -----------------------------------------------------------------------------
const AUTOSTART = path.join(process.env.XDG_CONFIG_HOME || path.join(os.homedir(), ".config"), "autostart", "foundry-touch-deck.desktop");
function startAtLogin() {
  if (IS_WIN) return app.getLoginItemSettings({ args: ["--hidden"] }).openAtLogin;
  return fs.existsSync(AUTOSTART);
}
function setStartAtLogin(on) {
  if (IS_WIN) app.setLoginItemSettings({ openAtLogin: !!on, args: ["--hidden"] });
  else if (on) {
    const exe = process.env.APPIMAGE || process.execPath;
    fs.mkdirSync(path.dirname(AUTOSTART), { recursive: true });
    fs.writeFileSync(AUTOSTART, `[Desktop Entry]\nType=Application\nName=Foundry Touch Deck\nExec="${exe}" --hidden\nX-GNOME-Autostart-enabled=true\n`);
  } else fs.rmSync(AUTOSTART, { force: true });
  push();
}

// ---- what the window and tray show --------------------------------------------------------------
function snapshot() {
  const st = relay?.status?.() ?? null;
  return {
    version: app.getVersion(),
    platform: process.platform,
    running: !!relay,
    error: relayError,
    port: relay?.cfg.port ?? null,
    pin: relay?.cfg.pin ?? null,
    urls: relay?.urls ?? [],
    byName: relay?.byName ?? null,
    manifest: relay ? `${relay.urls[0] ?? `http://localhost:${relay.cfg.port}`}/module/module.json` : null,
    qr,
    bridge: st?.bridge ?? null,
    decks: st?.decks ?? 0,
    update,
    startAtLogin: startAtLogin(),
    beta: !!prefs.beta,
    dataDir: DATA_DIR,
  };
}
let lastTray = "";
function push() {
  const s = snapshot();
  win?.webContents.send("state", s);
  const key = JSON.stringify([s.running, s.bridge?.online, s.bridge?.world, s.update.state, s.update.version, s.startAtLogin, s.decks]);
  if (key !== lastTray) { lastTray = key; buildTray(s); }
}
setInterval(push, 2000).unref();

// ---- window -------------------------------------------------------------------------------------
let win = null;
let quitting = false;
let toldAboutTray = false;
function showWindow() {
  if (win) { if (win.isMinimized()) win.restore(); win.show(); win.focus(); return; }
  win = new BrowserWindow({
    width: 460, height: 720, minWidth: 380, minHeight: 520, title: "Foundry Touch Deck", icon: ICON, show: false, autoHideMenuBar: true,
    backgroundColor: "#1d1a1f",
    webPreferences: { preload: path.join(HERE, "ui", "preload.cjs"), contextIsolation: true, sandbox: true, nodeIntegration: false },
  });
  win.removeMenu();
  win.loadFile(path.join(HERE, "ui", "index.html"));
  win.once("ready-to-show", () => { win.show(); push(); });
  // Links open in the real browser, never inside the app.
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) shell.openExternal(url); return { action: "deny" }; });
  win.webContents.on("will-navigate", (e) => e.preventDefault());
  win.on("close", (e) => {
    if (quitting) return;
    e.preventDefault();
    win.hide();
    if (!toldAboutTray && tray && Notification.isSupported()) {
      toldAboutTray = true;
      new Notification({ title: "Foundry Touch Deck is still running", body: "The relay keeps going in the background. Use the tray icon to open it again or quit.", icon: ICON }).show();
    }
  });
  win.on("closed", () => { win = null; });
}

// ---- tray ---------------------------------------------------------------------------------------
let tray = null;
function buildTray(s) {
  if (!tray) return;
  const statusLine = !s.running ? (s.error?.code === "EADDRINUSE" ? `Port ${relayPortGuess()} is in use` : "Relay stopped")
    : s.bridge?.online ? `Foundry connected · ${s.bridge.world ?? ""}` : "Waiting for Foundry";
  const upd = s.update;
  const updateItem = upd.state === "ready" ? { label: `Restart to update to ${upd.version}`, click: () => { log("install requested from the tray"); installUpdate(); } }
    : upd.state === "downloading" ? { label: `Downloading update ${upd.version ?? ""} (${upd.percent ?? 0}%)`, enabled: false }
      : { label: "Check for updates", enabled: upd.state !== "dev" && upd.state !== "checking", click: () => autoUpdater.checkForUpdates().catch(() => {}) };
  tray.setToolTip(`Foundry Touch Deck ${s.version}: ${statusLine}`);
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: statusLine, enabled: false },
    { type: "separator" },
    { label: "Show status, PIN and QR code", click: showWindow },
    { label: "Open the deck in this browser", enabled: s.running, click: () => shell.openExternal(`http://localhost:${s.port}`) },
    { label: "Copy deck address", enabled: !!s.urls[0], click: () => clipboard.writeText(s.urls[0]) },
    { type: "separator" },
    updateItem,
    { label: IS_WIN ? "Start with Windows" : "Start when I log in", type: "checkbox", checked: s.startAtLogin, click: (i) => setStartAtLogin(i.checked) },
    { label: "Restart relay", click: restartRelay },
    { label: "Open settings folder", click: () => shell.openPath(DATA_DIR) },
    { type: "separator" },
    { label: "Quit Foundry Touch Deck", click: quit },
  ]));
}
function relayPortGuess() { try { return JSON.parse(fs.readFileSync(path.join(DATA_DIR, "config.json"), "utf8")).port ?? 30500; } catch { return 30500; } }

async function restartRelay() { await stopRelay(); await startRelay(); }
async function quit() { quitting = true; await stopRelay(); app.quit(); }

// ---- window actions -----------------------------------------------------------------------------
ipcMain.handle("action", async (_e, name, arg) => {
  switch (name) {
    case "state": return snapshot();
    case "openDeck": if (relay) shell.openExternal(`http://localhost:${relay.cfg.port}`); return;
    case "copy": clipboard.writeText(String(arg ?? "")); return;
    case "openFolder": shell.openPath(DATA_DIR); return;
    case "restart": await restartRelay(); return snapshot();
    case "check": if (app.isPackaged) autoUpdater.checkForUpdates().catch(() => {}); return;
    case "install": log("install requested from the window"); await installUpdate(); return;
    case "startAtLogin": setStartAtLogin(!!arg); return snapshot();
    case "beta":
      prefs.beta = !!arg; savePrefs();
      if (app.isPackaged) { autoUpdater.allowPrerelease = prefs.beta; autoUpdater.checkForUpdates().catch(() => {}); }
      push(); return snapshot();
    case "releases": shell.openExternal("https://github.com/codyjgreen/Foundry-touch-deck/releases"); return;
    case "quit": await quit(); return;
    default: throw new Error(`Unknown action ${name}`);
  }
});

// ---- go -----------------------------------------------------------------------------------------
app.on("window-all-closed", () => { /* keep running in the tray */ });
app.on("before-quit", () => { quitting = true; });
process.on("uncaughtException", (e) => log("uncaught", e));

if (GOT_LOCK) app.whenReady().then(async () => {
  log(`start ${app.getVersion()} ${process.platform} packaged=${app.isPackaged} hidden=${START_HIDDEN}`);
  try {
    tray = new Tray(nativeImage.createFromPath(ICON).resize({ width: IS_WIN ? 16 : 22 }));
    tray.on("click", showWindow);
    tray.on("double-click", showWindow);
  } catch (e) { tray = null; log("no tray", e); }
  await startRelay();
  setupUpdates();
  // Started at login: stay in the tray. Otherwise (or with no tray to come back to) show the window.
  if (!START_HIDDEN || !tray || relayError) showWindow();
  if (relayError && START_HIDDEN && !tray) dialog.showErrorBox("Foundry Touch Deck", relayError.message);
});
