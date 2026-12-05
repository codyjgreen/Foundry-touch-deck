// Persisted deck layouts shared by every connected iPad.
import fs from "node:fs";
import path from "node:path";
import { DATA_DIR } from "./config.js";

const FILE = path.join(DATA_DIR, "decks.json");
const MAX_BYTES = 512 * 1024;

export const DEFAULT_DECKS = {
  rev: 1,
  hotbar: [
    { id: "hb-prev", label: "Prev", icon: "lucide:skip-back", color: "indigo", action: "combat.prev", params: {} },
    { id: "hb-next", label: "Next Turn", icon: "lucide:skip-forward", color: "indigo", action: "combat.next", params: {} },
    { id: "hb-dark", label: "Snuff all", icon: "lucide:moon", color: "slate", action: "light.all", params: { on: false } },
    { id: "hb-lit", label: "Lights on", icon: "lucide:lightbulb", color: "amber", action: "light.all", params: { on: true } },
  ],
  pages: [
    {
      id: "main",
      name: "Main",
      columns: 5,
      buttons: [
        { id: "b-start", label: "Start Combat", icon: "lucide:swords", color: "red", action: "combat.start", params: {} },
        { id: "b-npc", label: "Roll NPC Init", icon: "lucide:dices", color: "red", action: "combat.rollNPC", params: {} },
        { id: "b-end", label: "End Combat", icon: "lucide:flag", color: "slate", action: "combat.end", params: {} },
        { id: "b-day", label: "Daylight", icon: "lucide:sun", color: "amber", action: "scene.darkness", params: { value: 0, animate: true } },
        { id: "b-night", label: "Night", icon: "lucide:moon", color: "indigo", action: "scene.darkness", params: { value: 1, animate: true } },
        { id: "b-stop", label: "Stop Audio", icon: "lucide:stop", color: "red", action: "audio.stopAll", params: {} },
        { id: "b-d20", label: "GM d20", icon: "lucide:target", color: "violet", action: "roll.formula", params: { formula: "1d20", flavor: "GM roll", rollMode: "gm" } },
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

const isObj = (x) => !!x && typeof x === "object" && !Array.isArray(x);
const isStrList = (v) => Array.isArray(v) && v.every((x) => typeof x === "string");

/**
 * Shape check for a layout (the deck owns the details; this keeps garbage out of the shared file).
 * pages[] with buttons[]; optional pages[].scenes / sceneNames (string lists, per-scene pages),
 * pages[].hideOffScene (boolean), pages[].source (object with a string kind); optional moods[] of objects
 * with a string id and name; optional setup {done: boolean, at?: number}. Returns true or false.
 */
export function validDecks(doc) {
  if (!isObj(doc) || !Array.isArray(doc.pages) || !Array.isArray(doc.hotbar ?? [])) return false;
  const pageIds = new Set();
  const keyOk = (b) => isObj(b) && (b.id == null || typeof b.id === "string") && (b.action == null || typeof b.action === "string");
  // Key ids must be unique within a list (edits find keys by id).
  const uniqueIds = (list) => { const seen = new Set(); return list.every((b) => b.id == null || (!seen.has(b.id) && seen.add(b.id))); };
  if (!(doc.hotbar ?? []).every(keyOk) || !uniqueIds(doc.hotbar ?? [])) return false;
  for (const p of doc.pages) {
    if (!isObj(p) || !Array.isArray(p.buttons ?? [])) return false;
    // Page ids must be unique (pages are found by id), and every key must be an object.
    if (p.id != null) { if (typeof p.id !== "string" || pageIds.has(p.id)) return false; pageIds.add(p.id); }
    if (!(p.buttons ?? []).every(keyOk) || !uniqueIds(p.buttons ?? [])) return false;
    if (p.name != null && typeof p.name !== "string") return false;
    if (p.scenes != null && !isStrList(p.scenes)) return false;
    if (p.sceneNames != null && !isStrList(p.sceneNames)) return false;
    if (p.hideOffScene != null && typeof p.hideOffScene !== "boolean") return false;
    if (p.source != null && (!isObj(p.source) || typeof p.source.kind !== "string")) return false;
    if (p.profiles != null && !isStrList(p.profiles)) return false;
  }
  if (doc.profiles != null) {
    if (!Array.isArray(doc.profiles)) return false;
    const ids = new Set();
    for (const pr of doc.profiles) {
      if (!isObj(pr) || typeof pr.id !== "string" || typeof pr.name !== "string" || ids.has(pr.id)) return false;
      ids.add(pr.id);
    }
  }
  // Deck-wide look: { pack: "parchment", accent?: "#rrggbb" } (each device may follow it or not).
  if (doc.theme != null && (!isObj(doc.theme) || typeof doc.theme.pack !== "string" || doc.theme.pack.length > 40
    || (doc.theme.accent != null && !/^#[0-9a-f]{6}$/i.test(String(doc.theme.accent))))) return false;
  if (doc.setup != null && (!isObj(doc.setup) || typeof doc.setup.done !== "boolean" || (doc.setup.at != null && typeof doc.setup.at !== "number")
    || (doc.setup.worlds != null && (!isStrList(doc.setup.worlds) || doc.setup.worlds.length > 50)))) return false;
  if (doc.moods != null) {
    if (!Array.isArray(doc.moods)) return false;
    const ids = new Set();
    for (const m of doc.moods) {
      if (!isObj(m) || typeof m.id !== "string" || !m.id || typeof m.name !== "string" || ids.has(m.id)) return false;
      ids.add(m.id);
    }
  }
  return true;
}

/** Validate + persist. Returns the saved document or throws. */
export function saveDecks(doc, currentRev) {
  if (!validDecks(doc)) throw new Error("INVALID_DECKS");
  // The revision is required: a save that doesn't say which version it edits could overwrite another screen's work.
  if (doc.rev !== currentRev) throw new Error("CONFLICT");
  const next = { ...doc, hotbar: doc.hotbar ?? [], rev: currentRev + 1 };
  const json = JSON.stringify(next, null, 2);
  if (Buffer.byteLength(json) > MAX_BYTES) throw new Error("TOO_LARGE");
  fs.writeFileSync(FILE + ".tmp", json);
  fs.renameSync(FILE + ".tmp", FILE);
  return next;
}
