// The debug report: one plain-text file with everything needed to look into a problem (versions, connection,
// Foundry and relay details, keys that can't find their target, the deck's activity log). Pure; no secrets,
// and network addresses in failure messages, relay events and activity are replaced with [address].

import { redactAddresses as redact } from "./redact.js";
export { redact };

const line = (k, v) => `${k.padEnd(18)} ${v ?? "?"}`;
const time = (ms) => { const d = new Date(ms); return d.toTimeString().slice(0, 8); };

export function buildReport({ now = Date.now(), app, browser, screen, conn, bridge = {}, relayInfo, relayLog, debug, problems = [], notes = [], activityText = "", detailed = false }) {
  const out = [];
  // User names and Foundry's code locations only with detailed (Status: "Include user names and code locations").
  const who = (name, gm) => (detailed ? name : gm ? "a GM" : "a player");
  out.push(`Foundry Touch Deck debug report, ${new Date(now).toISOString()}`, "");
  out.push("== Versions");
  out.push(line("Deck", app), line("Relay", relayInfo?.version ?? relayLog?.version), line("Foundry module", bridge.module ?? debug?.module), line("Foundry", bridge.foundry ?? debug?.foundry));
  out.push(line("Game system", debug ? `${debug.system?.id} ${debug.system?.version}` : bridge.system));
  if (relayLog) out.push(line("Relay runtime", `Node ${relayLog.node} on ${relayLog.platform}, up ${Math.round((relayLog.uptimeSec ?? 0) / 60)} min`));
  out.push(line("Browser", browser), line("Screen", screen));
  for (const n of notes) out.push(`! ${redact(n)}`);
  out.push("", "== Connection");
  out.push(line("Deck → relay", conn), line("Relay → Foundry", bridge.online ? `online: ${detailed ? bridge.user ?? "GM" : "GM"} in ${bridge.world ?? "?"}` : "offline"));
  if (relayInfo?.ms != null) out.push(line("Round trip", `${relayInfo.ms} ms`));
  if (relayInfo?.decks != null) out.push(line("Decks open", relayInfo.decks));
  if (debug) {
    out.push("", "== Foundry");
    out.push(line("World", debug.world), line("Logged in as", `${who(debug.user, debug.isGM)}${detailed && debug.isGM ? " (GM)" : ""}; active GM: ${debug.activeGM ? who(debug.activeGM, true) : "none"}`));
    if (debug.scene) out.push(line("Viewed scene", `${debug.scene.name}${debug.scene.active ? " (active)" : ""}: ${["tokens", "lights", "doors", "sounds", "tiles", "regions", "notes"].map((k) => `${debug.scene[k]} ${k}`).join(", ")}`));
    if (debug.combat) out.push(line("Combat", `${debug.combat.started ? `round ${debug.combat.round}` : "not started"}, ${debug.combat.combatants} combatants${debug.combat.scene ? ` on ${debug.combat.scene}` : ""}`));
    out.push(line("Party", `${debug.party?.names?.join(", ") || "nobody"} (${debug.party?.source ?? "?"})`));
    const users = debug.users ?? [];
    out.push(line("Users", detailed ? users.join("; ") : `${users.length} (${users.filter((u) => / online/.test(u)).length} online, ${users.filter((u) => u.includes("(GM)")).length} GM); names left out`));
    out.push(line("Active modules", `${debug.modules?.length ?? 0}`));
    for (const m of debug.modules ?? []) out.push(`  ${m}`);
    if (debug.failures?.length) {
      out.push("", "== Recent failures in Foundry (newest last)");
      for (const f of debug.failures) out.push(`${time(f.at)}  ${f.action}: ${f.code} ${redact(f.message)}${detailed && f.where ? `\n          at ${redact(f.where)}` : ""}`);
    }
  } else out.push("", "== Foundry", "Not connected, so no details from Foundry.");
  out.push("", "== Keys that can't find what they point at");
  out.push(...(problems.length ? problems.map((p) => redact(`${p.where} › ${p.label}: ${p.reason}`)) : ["None."]));
  if (relayLog?.events?.length) {
    out.push("", "== Relay events (newest last)");
    for (const e of relayLog.events) out.push(`${time(e.at)}  ${redact(e.text)}`);
  }
  out.push("", "== Deck activity (newest last)", redact(activityText) || "Nothing recorded yet.");
  return out.join("\n") + "\n"; // free-text sections are redacted above, so versions like 1.2.3.4 stay readable
}
