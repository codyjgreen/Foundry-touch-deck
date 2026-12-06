// The debug report: has the sections someone investigating needs, and never the PIN or secrets.
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildReport } from "../web/src/lib/report.js";

test("report has versions, connection, Foundry details, failures, key problems, relay events and deck activity", () => {
  const r = buildReport({
    now: Date.UTC(2026, 11, 5, 12), app: "0.12.0", browser: "UA", screen: "1024×768 @2x", conn: "online",
    bridge: { online: true, user: "GM", world: "W", module: "0.12.0", foundry: "14.370" },
    relayInfo: { version: "0.12.0", ms: 12, decks: 2 },
    relayLog: { version: "0.12.0", node: "v22", platform: "win32", uptimeSec: 600, events: [{ at: 0, text: "deck connected: iPad (1 open)" }] },
    debug: { world: "W", user: "GM", isGM: true, activeGM: "GM", system: { id: "dnd5e", version: "6.1.2" }, module: "0.12.0", foundry: "14.370",
      scene: { name: "Cave", active: true, tokens: 3, lights: 2, doors: 1, sounds: 0, tiles: 0, regions: 0, notes: 0 }, combat: null,
      party: { names: ["Hans"], source: "fallback (no player has a character assigned)" }, users: ["GM (GM) online"], modules: ["foundry-touch-deck@0.12.0"],
      failures: [{ at: 0, action: "door.set", code: "NOT_FOUND", message: "Door not found" }] },
    problems: [{ where: "Main", label: "Alarm", reason: "No lights in the group “Alarm”." }],
    notes: ["The relay reports 0.11.2 but serves deck 0.12.0."],
    activityText: "12:00:00.000  error   door.set: NOT_FOUND",
  });
  for (const s of ["== Versions", "Deck               0.12.0", "Round trip         12 ms", "== Foundry", "Cave (active): 3 tokens", "Party              Hans (fallback", "foundry-touch-deck@0.12.0",
    "door.set: NOT_FOUND Door not found", "Main › Alarm", "deck connected: iPad", "== Deck activity", "! The relay reports"]) assert.ok(r.includes(s), s);
  assert.ok(!/pin|secret/i.test(r.replace(/never includes/i, "")), "no secrets");
});

test("without Foundry the report says so and still has the rest", () => {
  const r = buildReport({ app: "0.12.0", conn: "online", bridge: { online: false } });
  assert.match(r, /Not connected, so no details from Foundry/);
  assert.match(r, /Keys that can't find what they point at\nNone\./);
});

test("addresses are redacted from the report, clock times and versions are kept", async () => {
  const { redact } = await import("../web/src/lib/report.js");
  const out = redact("14:03:07  deck refused (192.168.0.42) and (::ffff:10.0.0.5) and (fe80::1c2:3:4) on Foundry 14.370");
  assert.equal(out, "14:03:07  deck refused ([address]) and ([address]) and ([address]) on Foundry 14.370");
});

test("an IPv4 address with a port is redacted, the port kept", async () => {
  const { redact } = await import("../web/src/lib/report.js");
  assert.equal(redact("open http://192.168.0.42:30000/game now"), "open http://[address]:30000/game now");
  assert.equal(redact("at 14:03:07, relay 0.13.8."), "at 14:03:07, relay 0.13.8.");
});

test("names and code locations are left out unless detailed", () => {
  const args = { app: "0.13.9", conn: "online", bridge: { online: true, user: "Cody", world: "W" },
    debug: { world: "W", user: "Cody", isGM: true, activeGM: "Cody", system: { id: "dnd5e", version: "6" }, party: {}, users: ["Cody (GM) online", "Ann → Hans"], modules: [],
      failures: [{ at: 0, action: "x", code: "ACTION_FAILED", message: "boom", where: "at foo (mod.js:1)" }] } };
  const plain = buildReport(args);
  assert.ok(!plain.includes("Cody") && !plain.includes("Ann") && !plain.includes("mod.js"), plain);
  assert.match(plain, /Users\s+2 \(1 online, 1 GM\); names left out/);
  const full = buildReport({ ...args, detailed: true });
  assert.ok(full.includes("Cody (GM)") && full.includes("Ann → Hans") && full.includes("mod.js:1"));
});

test("a bracketed IPv6 address with a port reads [address]:port", async () => {
  const { redact } = await import("../web/src/lib/report.js");
  assert.equal(redact("http://[fe80::1]:30000/game"), "http://[address]:30000/game");
});
