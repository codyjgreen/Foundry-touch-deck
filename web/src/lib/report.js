// The debug report: one plain-text file with everything needed to look into a problem (versions, connection,
// Foundry and relay details, keys that can't find their target, the deck's activity log). Pure; no secrets,
// and network addresses are replaced with [address] before it can be copied.

const line = (k, v) => `${k.padEnd(18)} ${v ?? "?"}`;
const time = (ms) => { const d = new Date(ms); return d.toTimeString().slice(0, 8); };

export function buildReport({ now = Date.now(), app, browser, screen, conn, bridge = {}, relayInfo, relayLog, debug, problems = [], notes = [], activityText = "" }) {
  const out = [];
  out.push(`Foundry Touch Deck debug report, ${new Date(now).toISOString()}`, "");
  out.push("== Versions");
  out.push(line("Deck", app), line("Relay", relayInfo?.version ?? relayLog?.version), line("Foundry module", bridge.module ?? debug?.module), line("Foundry", bridge.foundry ?? debug?.foundry));
  out.push(line("Game system", debug ? `${debug.system?.id} ${debug.system?.version}` : bridge.system));
  if (relayLog) out.push(line("Relay runtime", `Node ${relayLog.node} on ${relayLog.platform}, up ${Math.round((relayLog.uptimeSec ?? 0) / 60)} min`));
  out.push(line("Browser", browser), line("Screen", screen));
  for (const n of notes) out.push(`! ${n}`);
  out.push("", "== Connection");
  out.push(line("Deck → relay", conn), line("Relay → Foundry", bridge.online ? `online: ${bridge.user ?? "GM"} in ${bridge.world ?? "?"}` : "offline"));
  if (relayInfo?.ms != null) out.push(line("Round trip", `${relayInfo.ms} ms`));
  if (relayInfo?.decks != null) out.push(line("Decks open", relayInfo.decks));
  if (debug) {
    out.push("", "== Foundry");
    out.push(line("World", debug.world), line("Logged in as", `${debug.user}${debug.isGM ? " (GM)" : ""}; active GM: ${debug.activeGM ?? "none"}`));
    if (debug.scene) out.push(line("Viewed scene", `${debug.scene.name}${debug.scene.active ? " (active)" : ""}: ${["tokens", "lights", "doors", "sounds", "tiles", "regions", "notes"].map((k) => `${debug.scene[k]} ${k}`).join(", ")}`));
    if (debug.combat) out.push(line("Combat", `${debug.combat.started ? `round ${debug.combat.round}` : "not started"}, ${debug.combat.combatants} combatants${debug.combat.scene ? ` on ${debug.combat.scene}` : ""}`));
    out.push(line("Party", `${debug.party?.names?.join(", ") || "nobody"} (${debug.party?.source ?? "?"})`));
    out.push(line("Users", (debug.users ?? []).join("; ")));
    out.push(line("Active modules", `${debug.modules?.length ?? 0}`));
    for (const m of debug.modules ?? []) out.push(`  ${m}`);
    if (debug.failures?.length) {
      out.push("", "== Recent failures in Foundry (newest last)");
      for (const f of debug.failures) out.push(`${time(f.at)}  ${f.action}: ${f.code} ${f.message}${f.where ? `\n          at ${f.where}` : ""}`);
    }
  } else out.push("", "== Foundry", "Not connected, so no details from Foundry.");
  out.push("", "== Keys that can't find what they point at");
  out.push(...(problems.length ? problems.map((p) => `${p.where} › ${p.label}: ${p.reason}`) : ["None."]));
  if (relayLog?.events?.length) {
    out.push("", "== Relay events (newest last)");
    for (const e of relayLog.events) out.push(`${time(e.at)}  ${e.text}`);
  }
  out.push("", "== Deck activity (newest last)", activityText || "Nothing recorded yet.");
  return redact(out.join("\n") + "\n");
}

/** Network addresses are left out of a report that may be shared (the relay keeps them in its own log). */
export function redact(text) {
  return text
    .replace(/(?:::ffff:)?\b(?:\d{1,3}\.){3}\d{1,3}\b/gi, "[address]")
    // IPv6 has 3+ colons (clock times like 14:03:07 have two and are kept).
    .replace(/(?<![\w:])(?:[0-9a-f]{0,4}:){3,7}[0-9a-f]{1,4}(?![\w:])/gi, "[address]");
}
