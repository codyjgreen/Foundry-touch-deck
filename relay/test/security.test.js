// Security behaviour of the real relay process (spawned with a throwaway data dir).
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import http from "node:http";
import os from "node:os";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { WebSocket } from "ws";
import { createAuth } from "../src/auth.js";
import { isAllowedHost } from "../src/net.js";

const PORT = 30000 + Math.floor(Math.random() * 20000);
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "ftd-sec-"));
let proc;

before(async () => {
  proc = spawn(process.execPath, ["src/server.js"], {
    // fileURLToPath, not .pathname: "/C:/…" from a URL is not a directory Windows can spawn in.
    cwd: fileURLToPath(new URL("..", import.meta.url)),
    env: { ...process.env, FTD_PORT: String(PORT), FTD_DATA_DIR: dataDir, FTD_NO_QR: "1" },
    stdio: "ignore",
  });
  for (let i = 0; i < 50; i++) {
    try { await fetch(`http://127.0.0.1:${PORT}/api/health`); return; } catch { await new Promise((r) => setTimeout(r, 100)); }
  }
  throw new Error("relay did not start");
});
after(() => proc?.kill());

/** Raw request so we can set an arbitrary Host header (fetch won't). */
function get(pathname, host) {
  return new Promise((resolve, reject) => {
    http.get({ host: "127.0.0.1", port: PORT, path: pathname, headers: { host } }, (res) => {
      let body = ""; res.on("data", (c) => (body += c)); res.on("end", () => resolve({ status: res.statusCode, headers: res.headers, body }));
    }).on("error", reject);
  });
}

test("DNS rebinding: unknown host names are refused, IPs/localhost/.local allowed", async () => {
  assert.equal((await get("/api/health", "evil.example.com")).status, 421);
  assert.equal((await get("/api/health", `127.0.0.1:${PORT}`)).status, 200);
  assert.equal((await get("/api/health", `localhost:${PORT}`)).status, 200);
  assert.ok(isAllowedHost("gm-laptop.local:30500"));
  assert.ok(isAllowedHost("[::1]:30500"));
  assert.ok(!isAllowedHost("attacker.com"));
  assert.ok(isAllowedHost("deck.example.org", ["deck.example.org"]), "allowedHosts config");
  const ws = new WebSocket(`ws://127.0.0.1:${PORT}/ws`, { headers: { host: "evil.example.com" } });
  const err = await new Promise((r) => { ws.on("error", (e) => r(e)); ws.on("open", () => r(null)); });
  assert.ok(err, "websocket upgrade refused for unknown host");
});

test("security headers on every response", async () => {
  const r = await get("/", `127.0.0.1:${PORT}`);
  assert.match(r.headers["content-security-policy"], /script-src 'self'/);
  assert.match(r.headers["content-security-policy"], /object-src 'none'/);
  assert.equal(r.headers["x-content-type-options"], "nosniff");
  assert.equal(r.headers["referrer-policy"], "no-referrer");
  assert.equal(r.headers["x-powered-by"], undefined);
});

test("config file with the PIN and bridge secret is private to this user", { skip: process.platform === "win32" }, () => {
  const mode = fs.statSync(path.join(dataDir, "config.json")).mode & 0o777;
  assert.equal(mode, 0o600);
  assert.equal(fs.statSync(path.join(dataDir, "secret.json")).mode & 0o777, 0o600);
});

test("pairing requests show the page's real Origin, not what it claims", async () => {
  const cfg = JSON.parse(fs.readFileSync(path.join(dataDir, "config.json"), "utf8"));
  const login = await (await fetch(`http://127.0.0.1:${PORT}/api/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ pin: cfg.pin }) })).json();
  const deck = new WebSocket(`ws://127.0.0.1:${PORT}/ws`);
  const deckMsgs = [];
  deck.on("message", (m) => deckMsgs.push(JSON.parse(m)));
  await new Promise((r) => deck.on("open", r));
  deck.send(JSON.stringify({ v: 1, kind: "auth", role: "deck", session: login.session }));

  const evil = new WebSocket(`ws://127.0.0.1:${PORT}/ws`, { headers: { origin: "https://evil.example.com" } });
  await new Promise((r) => evil.on("open", r));
  evil.send(JSON.stringify({ v: 1, kind: "auth", role: "bridge", pair: true, info: { user: "Gamemaster", world: "Academics" } }));
  for (let i = 0; i < 40 && !deckMsgs.some((m) => m.topic === "pair.updated" && m.data.length); i++) await new Promise((r) => setTimeout(r, 50));
  const req = deckMsgs.findLast((m) => m.topic === "pair.updated").data[0];
  assert.equal(req.origin, "https://evil.example.com");
  assert.equal(req.world, "Academics", "self-reported text is shown separately");
  evil.close(); deck.close();
});

test("PIN guessing: per-address lockout and a global brake across addresses", () => {
  const a = createAuth({ pin: "123456", bridgeSecret: "x", sessionKey: "k", sessionDays: 1 });
  for (let i = 0; i < 5; i++) a.login("000000", "10.0.0.1");
  assert.equal(a.login("123456", "10.0.0.1").error, "THROTTLED", "locked after 5 misses");
  assert.equal(a.login("123456", "10.0.0.2").ok, true, "other devices unaffected");
  for (let i = 0; i < 60; i++) a.login("000000", `10.0.1.${i}`); // one guess each from 60 addresses
  assert.equal(a.login("123456", "10.0.0.3").error, "THROTTLED", "global brake engaged");
});
