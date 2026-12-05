// Demo mode: connects the real module code, running against a fake Foundry world, to your relay.
// Lets you try the deck UI without Foundry. Usage: npm start (one terminal), npm run demo (another).
import fs from "node:fs";
import { install, Hooks } from "../test/fake-foundry.mjs";

const dataDir = process.env.FTD_DATA_DIR ?? new URL("../relay/data/", import.meta.url).pathname;
const cfg = JSON.parse(fs.readFileSync(`${dataDir.replace(/\/$/, "")}/config.json`, "utf8"));
const fake = install();
// The demo shows every optional integration.
for (const m of Object.values(fake.mods)) m.active = true;
fake.dfreds.active = true;
await import("../module/scripts/main.js");
Hooks.callAll("init");
fake.settings.set("relayUrl", `ws://127.0.0.1:${cfg.port}/ws`);
fake.settings.set("secret", cfg.bridgeSecret);
Hooks.callAll("ready");
console.log(`Demo bridge connected to ws://127.0.0.1:${cfg.port}/ws — open the deck and play. Ctrl+C to stop.`);
