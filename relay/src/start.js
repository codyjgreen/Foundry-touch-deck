// The relay as a function: serves the deck web app and routes WebSocket traffic.
// Used by the command-line launcher (server.js, portable builds) and the desktop app.
import http from "node:http";
import os from "node:os";
import path from "node:path";
import fs from "node:fs";
import express from "express";
import { WebSocketServer } from "ws";
import { loadConfig, ROOT, DATA_DIR } from "./config.js";
import { createAuth } from "./auth.js";
import { createHub } from "./hub.js";
import { isLoopback, isPrivate, lanAddresses, isAllowedHost } from "./net.js";
import { loadDecks, saveDecks } from "./decks.js";
import { mountModuleDist } from "./module-dist.js";
import { mountThumbs } from "./thumbs.js";


/**
 * Start the relay. Resolves once it is listening, or rejects (e.code "EADDRINUSE" when the port is taken).
 * Set process.env.FTD_DATA_DIR before importing this module to choose where settings are kept.
 */
export async function startRelay() {
  const cfg = loadConfig();
  const auth = createAuth({ ...cfg, revokedFile: path.join(DATA_DIR, "revoked.json"), gmFile: path.join(DATA_DIR, "gm-screen.json") });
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
  // No file paths for other devices: the config location is only shown on this computer.
  app.use((req, res, next) => (hostOk(req.headers.host) ? next() : res.status(421).type("text").send(`Unknown host name. Add it to "allowedHosts" in ${isLoopback(req.socket.remoteAddress) ? cfg.configFile : "the relay's config.json"} if you meant to use it.`)));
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
  // Anyone on the network can reach this without a PIN, so it only says "up" and whether Foundry is
  // connected. The full summary (world, GM name) is for this computer only.
  app.get("/api/health", (req, res) => {
    const st = hub.status();
    res.json(isLoopback(req.socket.remoteAddress) ? { ok: true, ...st } : { ok: true, bridge: { online: !!st.bridge?.online } });
  });

  const PUBLIC = path.join(ROOT, "public");
  const INDEX = path.join(PUBLIC, "index.html");
  // Checked per request so `npm run build` works while the relay is running.
  app.use(express.static(PUBLIC, { index: false, maxAge: "1h" }));
  app.get(/^\/(?!api\/|module\/).*/, (_req, res) => {
    if (!fs.existsSync(INDEX)) return res.status(503).type("text").send("Web app not built yet. Run `npm run build` in the repo root.");
    res.set("Cache-Control", "no-cache").sendFile("index.html", { root: PUBLIC }, (err) => err && !res.headersSent && res.status(503).end());
  });

  // Last: any error (e.g. malformed JSON) gets a short answer, never a stack trace with install paths.
  app.use((err, _req, res, _next) => {
    if (res.headersSent) return;
    const status = err?.status ?? err?.statusCode ?? 500;
    res.status(status >= 400 && status < 600 ? status : 500).json({ ok: false, error: status === 400 ? "BAD_REQUEST" : "SERVER_ERROR" });
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({
    server, path: "/ws", maxPayload: 2_000_000,
    verifyClient: ({ req }) => hostOk(req.headers.host) && (cfg.allowRemoteBridge || deckAddrOk(req.socket.remoteAddress)),
  });
  wss.on("connection", hub.onConnection);

  // Drop dead sockets (iPads sleeping mid-session never send a close frame).
  const heartbeat = setInterval(() => {
    for (const ws of wss.clients) {
      if (!ws.isAlive) { ws.terminate(); continue; }
      ws.isAlive = false;
      ws.ping();
    }
  }, 15_000).unref();

  // ws re-emits the HTTP server's errors; the listen promise below is what reports them.
  wss.on("error", () => {});
  try {
    await new Promise((resolve, reject) => {
      server.once("error", reject);
      server.listen(cfg.port, cfg.host, () => { server.off("error", reject); resolve(); });
    });
  } catch (e) {
    clearInterval(heartbeat);
    wss.close();
    throw e;
  }
  const urls = lanAddresses().map((a) => `http://${a}:${cfg.port}`);
  const byName = `http://${os.hostname().replace(/\.local$/i, "").toLowerCase()}.local:${cfg.port}`;
  return {
    cfg, urls, byName,
    /** Bridge (Foundry) and deck connection summary, same as /api/health. */
    status: () => hub.status(),
    close: () => new Promise((resolve) => {
      clearInterval(heartbeat);
      for (const ws of wss.clients) ws.terminate();
      wss.close();
      server.closeAllConnections?.();
      server.close(() => resolve());
    }),
  };
}
