// Persisted deck layouts shared by every connected iPad.
import fs from "node:fs";
import path from "node:path";
import { DATA_DIR } from "./config.js";

const FILE = path.join(DATA_DIR, "decks.json");
const MAX_BYTES = 512 * 1024;

export const DEFAULT_DECKS = {
  rev: 1,
  hotbar: [
    { id: "hb-prev", label: "Prev", icon: "⏮️", color: "indigo", action: "combat.prev", params: {} },
    { id: "hb-next", label: "Next Turn", icon: "⏭️", color: "indigo", action: "combat.next", params: {} },
    { id: "hb-dark", label: "Snuff all", icon: "🌑", color: "slate", action: "light.all", params: { on: false } },
    { id: "hb-lit", label: "Lights on", icon: "💡", color: "amber", action: "light.all", params: { on: true } },
  ],
  pages: [
    {
      id: "main",
      name: "Main",
      columns: 5,
      buttons: [
        { id: "b-start", label: "Start Combat", icon: "⚔️", color: "red", action: "combat.start", params: {} },
        { id: "b-npc", label: "Roll NPC Init", icon: "🎲", color: "red", action: "combat.rollNPC", params: {} },
        { id: "b-end", label: "End Combat", icon: "🏳️", color: "slate", action: "combat.end", params: {} },
        { id: "b-day", label: "Daylight", icon: "☀️", color: "amber", action: "scene.darkness", params: { value: 0, animate: true } },
        { id: "b-night", label: "Night", icon: "🌙", color: "indigo", action: "scene.darkness", params: { value: 1, animate: true } },
        { id: "b-stop", label: "Stop Audio", icon: "⏹️", color: "red", action: "audio.stopAll", params: {} },
        { id: "b-d20", label: "GM d20", icon: "🎯", color: "violet", action: "roll.formula", params: { formula: "1d20", flavor: "GM roll", rollMode: "gm" } },
      ],
    },
  ],
};

export function loadDecks() {
  try {
    const d = JSON.parse(fs.readFileSync(FILE, "utf8"));
    if (d && Array.isArray(d.pages)) return d;
  } catch { /* fall through */ }
  return structuredClone(DEFAULT_DECKS);
}

/** Validate + persist. Returns the saved document or throws. */
export function saveDecks(doc, currentRev) {
  if (!doc || !Array.isArray(doc.pages) || !Array.isArray(doc.hotbar ?? [])) throw new Error("INVALID_DECKS");
  if (typeof doc.rev === "number" && doc.rev !== currentRev) throw new Error("CONFLICT");
  const next = { ...doc, hotbar: doc.hotbar ?? [], rev: currentRev + 1 };
  const json = JSON.stringify(next, null, 2);
  if (Buffer.byteLength(json) > MAX_BYTES) throw new Error("TOO_LARGE");
  fs.writeFileSync(FILE + ".tmp", json);
  fs.renameSync(FILE + ".tmp", FILE);
  return next;
}
