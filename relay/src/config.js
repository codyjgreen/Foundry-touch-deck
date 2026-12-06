// Loads relay/data/config.json (created from the example on first run) and
// generates any missing secrets so the relay is usable out of the box.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const DATA_DIR = process.env.FTD_DATA_DIR ?? path.join(ROOT, "data");

const CONFIG_FILE = path.join(DATA_DIR, "config.json");
const EXAMPLE_FILE = path.join(DATA_DIR, "config.example.json");
const SECRET_FILE = path.join(DATA_DIR, "secret.json");

const DEFAULTS = {
  port: 30500,
  host: "0.0.0.0",
  pin: "",
  bridgeSecret: "",
  allowRemoteBridge: false,
  lanOnly: true,
  sessionDays: 30,
  allowedHosts: [], // extra hostnames the deck may be opened by (besides IPs, localhost, *.local, this machine's name)
  pairing: true, // let Foundry request a secret by approval on the deck (set false after pairing for extra safety)
  requestTimeoutMs: 8000,
};

function readJson(file) {
  try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch { return null; }
}

export function loadConfig() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  let cfg = readJson(CONFIG_FILE);
  const created = !cfg;
  if (!cfg) cfg = readJson(EXAMPLE_FILE) ?? {};
  cfg = { ...DEFAULTS, ...cfg };

  let changed = created;
  if (!cfg.bridgeSecret) {
    cfg.bridgeSecret = crypto.randomBytes(18).toString("base64url");
    changed = true;
  }
  if (!cfg.pin || cfg.pin === "1234") {
    if (created || !cfg.pin) {
      cfg.pin = String(crypto.randomInt(0, 1_000_000)).padStart(6, "0");
      changed = true;
    }
  }
  // Environment overrides (handy for Docker / one-off runs).
  if (process.env.FTD_PORT) cfg.port = Number(process.env.FTD_PORT);
  if (process.env.FTD_PIN) cfg.pin = process.env.FTD_PIN;
  if (process.env.FTD_BRIDGE_SECRET) cfg.bridgeSecret = process.env.FTD_BRIDGE_SECRET;
  // A short or old PIN still works (so nobody is locked out by an update), but say so plainly.
  if (!/^\d{6}$/.test(String(cfg.pin))) console.warn("[config] The deck PIN isn't 6 digits, which makes it easy to guess. Set a new 6-digit \"pin\" in config.json (or the FTD_PIN setting) and restart the relay.");

  // config.json holds the PIN and bridge secret: readable by this user only.
  if (changed) fs.writeFileSync(CONFIG_FILE, JSON.stringify(cfg, null, 2) + "\n", { mode: 0o600 });
  try { fs.chmodSync(CONFIG_FILE, 0o600); } catch { /* Windows: ACLs already per-user in the profile */ }

  let secret = readJson(SECRET_FILE)?.sessionKey;
  if (!secret) {
    secret = crypto.randomBytes(32).toString("base64url");
    fs.writeFileSync(SECRET_FILE, JSON.stringify({ sessionKey: secret }) + "\n", { mode: 0o600 });
  }
  return { ...cfg, sessionKey: secret, configFile: CONFIG_FILE, created };
}
