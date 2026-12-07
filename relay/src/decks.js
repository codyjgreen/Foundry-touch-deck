// Persisted deck layouts, one per Foundry world, shared by every connected screen.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { DATA_DIR } from "./config.js";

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
  // Which world the layout belongs to (stamped by the relay; checked on save so worlds never overwrite each other).
  if (doc.world != null && (typeof doc.world !== "string" || doc.world.length > 80)) return false;
  if (doc.worldTitle != null && (typeof doc.worldTitle !== "string" || doc.worldTitle.length > 200)) return false;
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

/** Validate + persist one layout to `file`. Returns the saved document or throws. */
function writeDeck(file, doc, currentRev, stamp = {}) {
  if (!validDecks(doc)) throw new Error("INVALID_DECKS");
  // The revision is required: a save that doesn't say which version it edits could overwrite another screen's work.
  if (doc.rev !== currentRev) throw new Error("CONFLICT");
  const next = { ...doc, ...stamp, hotbar: doc.hotbar ?? [], rev: currentRev + 1 };
  const json = JSON.stringify(next, null, 2);
  if (Buffer.byteLength(json) > MAX_BYTES) throw new Error("TOO_LARGE");
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file + ".tmp", json);
  fs.renameSync(file + ".tmp", file);
  return next;
}

const readJson = (file) => { try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch { return null; } };

/**
 * Layouts kept per Foundry world: worlds/<world>.json in the data folder, so a deck signed into another
 * world never shows (or saves over) the first world's keys, moods and scene pages.
 *
 * The world in use is the one Foundry last connected from (remembered in worlds/current.json, so the
 * deck shows the right layout before Foundry is back). A layout from before per-world decks (decks.json)
 * becomes the layout of the world it was first set up in, and is kept as decks.before-worlds.json.
 * Every saved layout carries `world` (the key) and `worldTitle`.
 */
export function createDeckStore(dir = DATA_DIR) {
  const worldsDir = path.join(dir, "worlds");
  const legacyFile = path.join(dir, "decks.json");
  const currentFile = path.join(worldsDir, "current.json");
  // Foundry world ids are already safe slugs; anything else is cleaned and given a short hash so two never collide.
  const fileFor = (key) => {
    const k = String(key);
    const clean = k.replace(/[^a-z0-9_-]/gi, "_").slice(0, 60);
    const name = clean === k && k !== "current" ? k : `${clean}-${crypto.createHash("sha1").update(k).digest("hex").slice(0, 8)}`;
    return path.join(worldsDir, `${name}.json`);
  };
  const valid = (d) => d && Array.isArray(d.pages);
  const fresh = (key, title) => ({ ...structuredClone(DEFAULT_DECKS), world: key, worldTitle: title ?? null });

  function current() {
    const c = readJson(currentFile);
    return c && typeof c.world === "string" ? { world: c.world, title: c.title ?? null } : null;
  }

  /** The layout for a world; `aliases` are older keys it may be saved under (its title, from older modules). */
  function load(key, { title, aliases = [] } = {}) {
    if (key == null) {
      // No world has connected yet: the old single layout (or the starter one) until one does.
      const legacy = readJson(legacyFile);
      return valid(legacy) ? { ...legacy, world: null } : fresh(null, null);
    }
    const own = readJson(fileFor(key));
    if (valid(own)) {
      const doc = { ...own, world: key, worldTitle: title ?? own.worldTitle ?? null };
      // Keep the title current on disk too (the list other worlds copy from shows it).
      if (title && own.worldTitle !== title) try { fs.writeFileSync(fileFor(key), JSON.stringify(doc, null, 2)); } catch { /* shown from memory anyway */ }
      return doc;
    }
    for (const a of aliases) {
      if (a == null || a === key) continue;
      const old = readJson(fileFor(a));
      if (!valid(old)) continue;
      // Same world, saved under its title by an older module: move it to the id.
      fs.mkdirSync(worldsDir, { recursive: true });
      fs.renameSync(fileFor(a), fileFor(key));
      return { ...old, world: key, worldTitle: title ?? old.worldTitle ?? null };
    }
    // The layout from before per-world decks belongs to the world it was first set up in (or, if it never
    // was, to the first world that connects). Other worlds start fresh and can copy it from the list.
    const legacy = readJson(legacyFile);
    if (valid(legacy)) {
      const first = legacy.setup?.worlds?.[0];
      const owner = first == null || first === key || aliases.includes(first) ? key : first;
      const doc = { ...legacy, world: owner, worldTitle: owner === key ? title ?? null : legacy.worldTitle ?? first };
      fs.mkdirSync(worldsDir, { recursive: true });
      if (!fs.existsSync(fileFor(owner))) fs.writeFileSync(fileFor(owner), JSON.stringify(doc, null, 2));
      fs.renameSync(legacyFile, path.join(dir, "decks.before-worlds.json"));
      if (owner === key) return doc;
    }
    return fresh(key, title);
  }

  function save(doc, currentRev, key = doc?.world ?? null, title = null) {
    // Before any world has connected, edits go to the old single file (handed to the first world later).
    if (key == null) return writeDeck(legacyFile, { ...doc }, currentRev, { world: null });
    return writeDeck(fileFor(key), doc, currentRev, { world: key, worldTitle: title ?? doc.worldTitle ?? null });
  }

  function setCurrent(key, title) {
    fs.mkdirSync(worldsDir, { recursive: true });
    fs.writeFileSync(currentFile, JSON.stringify({ world: key, title: title ?? null }));
  }

  /** Every world with a saved layout: [{ world, title, pages, keys, moods, at }]. */
  function list() {
    let names = [];
    try { names = fs.readdirSync(worldsDir).filter((n) => n.endsWith(".json") && n !== "current.json"); } catch { return []; }
    return names.flatMap((n) => {
      const file = path.join(worldsDir, n);
      const d = readJson(file);
      if (!valid(d) || typeof d.world !== "string") return [];
      let at = null;
      try { at = fs.statSync(file).mtimeMs; } catch { /* gone */ }
      return [{ world: d.world, title: d.worldTitle ?? d.world, pages: d.pages.length, keys: d.pages.reduce((n2, p) => n2 + (p.buttons?.length ?? 0), 0), moods: d.moods?.length ?? 0, at }];
    }).sort((a, b) => (b.at ?? 0) - (a.at ?? 0));
  }

  /** A world's saved layout (to copy from), or null. */
  const peek = (key) => { const d = readJson(fileFor(key)); return valid(d) ? d : null; };

  return { load, save, current, setCurrent, list, peek };
}
