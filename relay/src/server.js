// Foundry Touch Deck relay: serves the deck web app + routes WebSocket traffic.
import http from "node:http";
import os from "node:os";
import path from "node:path";
import fs from "node:fs";
import express from "express";
import { WebSocketServer } from "ws";
import { loadConfig, ROOT } from "./config.js";
import { createAuth } from "./auth.js";
import { createHub } from "./hub.js";
import { isLoopback, isPrivate, lanAddresses, isAllowedHost } from "./net.js";
import { loadDecks, saveDecks } from "./decks.js";
import { mountModuleDist } from "./module-dist.js";
import { mountThumbs } from "./thumbs.js";

const cfg = loadConfig();
const auth = createAuth(cfg);
const deckAddrOk = (ip) => !cfg.lanOnly || isPrivate(ip);
const hub = createHub({
  auth,
  decks: { load: loadDecks, save: saveDecks },
  requestTimeoutMs: cfg.requestTimeoutMs,
  isBridgeAddrOk: (ip) => cfg.allowRemoteBridge || isLoopback(ip),
  isDeckAddrOk: deckAddrOk,
  pairingEnabled: cfg.pairing !== false,
});
const hostOk = (h) => isAllowedHost(h, cfg.allowedHosts);

// Content Security Policy: no inline or third-party scripts, even if HTML from Foundry slips through.
const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https: http:",
  "media-src 'self' https: http:",
  "connect-src 'self' ws: wss:",
  "font-src 'self' data:",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'self'",
].join("; ");

const app = express();
app.disable("x-powered-by");
app.use(express.json({ limit: "64kb" }));
app.use((req, res, next) => (deckAddrOk(req.socket.remoteAddress) ? next() : res.status(403).send("LAN only")));
app.use((req, res, next) => (hostOk(req.headers.host) ? next() : res.status(421).type("text").send(`Unknown host name. Add it to "allowedHosts" in ${cfg.configFile} if you meant to use it.`)));
app.use((_req, res, next) => {
  res.set({
    "Content-Security-Policy": CSP,
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "X-Frame-Options": "SAMEORIGIN",
    "Cross-Origin-Opener-Policy": "same-origin",
  });
  next();
});

app.post("/api/login", (req, res) => {
  const r = auth.login(String(req.body?.pin ?? ""), req.socket.remoteAddress, req.body?.device);
  if (!r.ok) return res.status(r.error === "THROTTLED" ? 429 : 401).json(r);
  res.json(r);
});
mountModuleDist(app);
mountThumbs(app, { allowedOrigins: () => hub.allowedOrigins() });
app.get("/api/health", (_req, res) => res.json({ ok: true, ...hub.status() }));

const PUBLIC = path.join(ROOT, "public");
const INDEX = path.join(PUBLIC, "index.html");
// Checked per request so `npm run build` works while the relay is running.
app.use(express.static(PUBLIC, { index: false, maxAge: "1h" }));
app.get(/^\/(?!api\/|module\/).*/, (_req, res) => {
  if (!fs.existsSync(INDEX)) return res.status(503).type("text").send("Web app not built yet. Run `npm run build` in the repo root.");
  res.set("Cache-Control", "no-cache").sendFile("index.html", { root: PUBLIC }, (err) => err && !res.headersSent && res.status(503).end());
});

const server = http.createServer(app);
const wss = new WebSocketServer({
  server, path: "/ws", maxPayload: 2_000_000,
  verifyClient: ({ req }) => hostOk(req.headers.host) && (cfg.allowRemoteBridge || deckAddrOk(req.socket.remoteAddress)),
});
wss.on("connection", hub.onConnection);

// Drop dead sockets (iPads sleeping mid-session never send a close frame).
setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.isAlive) { ws.terminate(); continue; }
    ws.isAlive = false;
    ws.ping();
  }
}, 15_000).unref();

server.on("error", (e) => {
  if (e.code === "EADDRINUSE") {
    console.error(`\n  Port ${cfg.port} is already in use. Foundry Touch Deck is probably already running in another window.`);
    console.error(`  Close that window first, or change "port" in ${cfg.configFile}\n`);
  } else console.error("\n  Relay failed to start:", e.message, "\n");
  process.exit(1);
});

server.listen(cfg.port, cfg.host, async () => {
  const urls = lanAddresses().map((a) => `http://${a}:${cfg.port}`);
  console.log(`\n  Foundry Touch Deck relay\n  ────────────────────────`);
  console.log(`  Deck (iPad / any browser):  ${urls.join("  ") || `http://localhost:${cfg.port}`}`);
  const byName = `http://${os.hostname().replace(/\.local$/i, "").toLowerCase()}.local:${cfg.port}`;
  console.log(`  Or by computer name:        ${byName}   (survives IP changes; best for an iPad Home Screen icon)`);
  console.log(`  Deck PIN:                   ${cfg.pin}`);
  console.log(`  Foundry module settings →   Relay URL: ws://127.0.0.1:${cfg.port}/ws`);
  console.log(`                              Pair from the deck, or use the bridge secret in the config file`);
  console.log(`  Install module (Manifest URL): ${(urls[0] ?? `http://localhost:${cfg.port}`)}/module/module.json`);
  console.log(`  Config file:                ${cfg.configFile}\n`);
  if (urls[0] && process.env.FTD_NO_QR !== "1") {
    try {
      const qr = (await import("qrcode-terminal")).default;
      qr.generate(urls[0], { small: true }, (code) => console.log(`  Scan with the iPad camera to open the deck:\n${code.replace(/^/gm, "  ")}\n`));
    } catch { /* QR is a nicety */ }
  }
});
