// Foundry Touch Deck relay: serves the deck web app + routes WebSocket traffic.
import http from "node:http";
import path from "node:path";
import fs from "node:fs";
import express from "express";
import { WebSocketServer } from "ws";
import { loadConfig, ROOT } from "./config.js";
import { createAuth } from "./auth.js";
import { createHub } from "./hub.js";
import { isLoopback, isPrivate, lanAddresses } from "./net.js";
import { loadDecks, saveDecks } from "./decks.js";

const cfg = loadConfig();
const auth = createAuth(cfg);
const deckAddrOk = (ip) => !cfg.lanOnly || isPrivate(ip);
const hub = createHub({
  auth,
  decks: { load: loadDecks, save: saveDecks },
  requestTimeoutMs: cfg.requestTimeoutMs,
  isBridgeAddrOk: (ip) => cfg.allowRemoteBridge || isLoopback(ip),
  isDeckAddrOk: deckAddrOk,
});

const app = express();
app.disable("x-powered-by");
app.use(express.json({ limit: "64kb" }));
app.use((req, res, next) => (deckAddrOk(req.socket.remoteAddress) ? next() : res.status(403).send("LAN only")));

app.post("/api/login", (req, res) => {
  const r = auth.login(String(req.body?.pin ?? ""), req.socket.remoteAddress, req.body?.device);
  if (!r.ok) return res.status(r.error === "THROTTLED" ? 429 : 401).json(r);
  res.json(r);
});
app.get("/api/health", (_req, res) => res.json({ ok: true, ...hub.status() }));

const PUBLIC = path.join(ROOT, "public");
if (fs.existsSync(path.join(PUBLIC, "index.html"))) {
  app.use(express.static(PUBLIC, { index: "index.html", maxAge: "1h", setHeaders(res, file) {
    if (file.endsWith("index.html") || file.endsWith(".webmanifest")) res.setHeader("Cache-Control", "no-cache");
  } }));
  app.get(/^\/(?!api\/).*/, (_req, res) => res.sendFile(path.join(PUBLIC, "index.html")));
} else {
  app.get("/", (_req, res) => res.type("text").send("Web app not built yet. Run `npm run build` in the repo root."));
}

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: "/ws", maxPayload: 2_000_000 });
wss.on("connection", hub.onConnection);

// Drop dead sockets (iPads sleeping mid-session never send a close frame).
setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.isAlive) { ws.terminate(); continue; }
    ws.isAlive = false;
    ws.ping();
  }
}, 15_000).unref();

server.listen(cfg.port, cfg.host, () => {
  const urls = lanAddresses().map((a) => `http://${a}:${cfg.port}`);
  console.log(`\n  Foundry Touch Deck relay\n  ────────────────────────`);
  console.log(`  Deck (iPad / any browser):  ${urls.join("  ") || `http://localhost:${cfg.port}`}`);
  console.log(`  Deck PIN:                   ${cfg.pin}`);
  console.log(`  Foundry module settings →   Relay URL: ws://127.0.0.1:${cfg.port}/ws`);
  console.log(`                              Bridge secret: ${cfg.bridgeSecret}`);
  console.log(`  Config file:                ${cfg.configFile}\n`);
});
