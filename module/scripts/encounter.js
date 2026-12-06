// Quick encounter: find monsters (world actors and Actor compendiums), then drop them on the viewed scene,
// hidden, around the middle of the GM's view. The Fight panel's "Hold: reveal & fight" (encounter.reveal) then
// unhides them, adds them to combat, rolls their initiative and starts. Compendium monsters are imported into the
// world once (into a "Quick encounters" folder) and reused after that.

import { ActionError, need, sceneOrThrow } from "./errors.js";
import { absUrl } from "./compat.js";

const FOLDER = "Quick encounters";
const MAX_TOKENS = 20;

// Compendium indexes are cached per session.
const indexCache = new Map();
function packIndex(pack) {
  if (!indexCache.has(pack.collection)) {
    indexCache.set(pack.collection, pack.getIndex({ fields: ["img", "type", "system.details.cr", "system.details.level.value"] }).then((ix) => [...ix])
      .catch(() => { indexCache.delete(pack.collection); return []; })); // a failed pack is tried again next search
  }
  return indexCache.get(pack.collection);
}

/** A creature's challenge (D&D CR as "1/4", or PF2e level), from a document or an index entry. */
export function challengeOf(x) {
  const cr = foundry.utils.getProperty(x, "system.details.cr");
  if (cr != null && cr !== "") { const n = Number(cr); return { label: n > 0 && n < 1 ? `CR 1/${Math.round(1 / n)}` : `CR ${cr}`, value: n }; }
  const lvl = foundry.utils.getProperty(x, "system.details.level.value");
  if (lvl != null && lvl !== "") return { label: `Level ${lvl}`, value: Number(lvl) };
  return null;
}

/**
 * Where to put `n` tokens: a compact block of grid squares centred on (cx, cy), snapped to the grid.
 * Pure, so it can be tested; size is the grid size in pixels.
 */
export function blockPositions(n, { cx, cy, size }) {
  const cols = Math.ceil(Math.sqrt(n));
  const rows = Math.ceil(n / cols);
  const x0 = Math.round((cx - (cols * size) / 2) / size) * size;
  const y0 = Math.round((cy - (rows * size) / 2) / size) * size;
  return Array.from({ length: n }, (_, i) => ({ x: x0 + (i % cols) * size, y: y0 + Math.floor(i / cols) * size }));
}

/** Rank search hits: exact name, then starts with, then contains; stable otherwise. */
export function rankHits(list, query) {
  const q = String(query).trim().toLowerCase();
  const rank = (x) => { const n = x.name.toLowerCase(); return n === q ? 0 : n.startsWith(q) ? 1 : 2; };
  return list.map((x, i) => [x, i]).sort((a, b) => rank(a[0]) - rank(b[0]) || a[1] - b[1]).map(([x]) => x);
}

const isMonster = (type) => !type || type === "npc" || type === "hazard" || type === "creature";

// In-flight work shared between taps, so two quick taps (or two screens) never import the same monster twice.
const importing = new Map(); // compendium uuid -> Promise<Actor>
let folderPromise = null;
const placements = new Map(); // opId -> Promise<result>: the same placement asked twice is done once

async function sourceFor(uuid) {
  const src = await fromUuid(uuid);
  if (!src || src.documentName !== "Actor") throw new ActionError("NOT_FOUND", "That creature isn't available any more.");
  if (!isMonster(src.type)) throw new ActionError("NOT_ALLOWED", `${src.name} isn't a monster, so it can't be placed from here.`);
  return src;
}
function encounterFolder() {
  folderPromise ??= (async () => game.folders.find((f) => f.type === "Actor" && f.name === FOLDER) ?? Folder.create({ name: FOLDER, type: "Actor" }))()
    .catch((e) => { folderPromise = null; throw e; });
  return folderPromise;
}
async function worldActorFor(src) {
  if (!src.pack) return src; // already a world actor
  const uuid = src.uuid;
  // Reuse an earlier import of the same compendium entry.
  const existing = game.actors.find((a) => a._stats?.compendiumSource === uuid || a.flags?.core?.sourceId === uuid);
  if (existing) return existing;
  if (!importing.has(uuid)) {
    importing.set(uuid, (async () => {
      const folder = await encounterFolder();
      return game.actors.importFromCompendium(game.packs.get(src.pack), src.id, { folder: folder.id });
    })().finally(() => setTimeout(() => importing.delete(uuid), 5000)));
  }
  return importing.get(uuid);
}

/** Keep a block of positions inside the scene's playable area (rect: { x, y, width, height }). */
export function clampInto(spots, rect, size) {
  if (!rect) return spots;
  const minX = rect.x, minY = rect.y, maxX = rect.x + rect.width - size, maxY = rect.y + rect.height - size;
  const dx = Math.min(0, maxX - Math.max(...spots.map((p) => p.x))) + Math.max(0, minX - Math.min(...spots.map((p) => p.x)));
  const dy = Math.min(0, maxY - Math.max(...spots.map((p) => p.y))) + Math.max(0, minY - Math.min(...spots.map((p) => p.y)));
  return spots.map((p) => ({ x: p.x + dx, y: p.y + dy }));
}

/**
 * Move any spot that would land on an existing token (or on another new one) to the nearest free spot, searching
 * outward ring by ring in steps of `step` (the new creatures' footprint). occupied: [{ x, y, w, h }] in pixels.
 * Spots that can't be freed within maxRings stay where they were. Pure, so it can be tested.
 */
export function avoidOccupied(spots, occupied, { step, rect = null, maxRings = 12 }) {
  const taken = [...occupied];
  const hits = (x, y) => taken.some((o) => x < o.x + o.w && x + step > o.x && y < o.y + o.h && y + step > o.y);
  const inside = (x, y) => !rect || (x >= rect.x && y >= rect.y && x + step <= rect.x + rect.width && y + step <= rect.y + rect.height);
  return spots.map((p) => {
    let best = p;
    if (hits(p.x, p.y)) {
      search: for (let r = 1; r <= maxRings; r++) {
        for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue; // only this ring
          const x = p.x + dx * step, y = p.y + dy * step;
          if (inside(x, y) && !hits(x, y)) { best = { x, y }; break search; }
        }
      }
    }
    taken.push({ x: best.x, y: best.y, w: step, h: step });
    return best;
  });
}

async function place({ entries, sceneId }) {
  const scene = sceneOrThrow();
  if (sceneId && sceneId !== scene.id) throw new ActionError("CHANGED", "The scene changed in Foundry, so nothing was placed. Try again on this scene.");
  if (!Array.isArray(entries) || !entries.length) throw new ActionError("BAD_PARAMS", "Pick at least one creature.");
  const want = entries.map((e) => ({ uuid: String(need(e?.uuid, "uuid")), count: Math.max(1, Math.min(MAX_TOKENS, Math.floor(Number(e?.count) || 1))) }));
  const total = want.reduce((n, e) => n + e.count, 0);
  if (total > MAX_TOKENS) throw new ActionError("BAD_PARAMS", `Up to ${MAX_TOKENS} creatures at a time.`);
  // Check every creature before importing any, so a bad pick doesn't leave half an import behind.
  const sources = await Promise.all(want.map((e) => sourceFor(e.uuid)));
  const size = scene.grid?.size ?? canvas.grid?.size ?? 100;
  const big = Math.max(1, ...sources.map((s) => Math.ceil(Math.max(Number(s.prototypeToken?.width) || 1, Number(s.prototypeToken?.height) || 1))));
  const view = canvas.stage?.pivot ?? { x: scene.width / 2, y: scene.height / 2 };
  // Spaced by the biggest creature's footprint, snapped to the grid, and kept on the map.
  let spots = blockPositions(total, { cx: view.x, cy: view.y, size: size * big });
  spots = spots.map((p) => { try { return canvas.grid?.getSnappedPoint ? canvas.grid.getSnappedPoint(p, { mode: CONST.GRID_SNAPPING_MODES.TOP_LEFT_CORNER }) : p; } catch { return p; } });
  spots = clampInto(spots, canvas.dimensions?.sceneRect, size * big);
  // Never on top of a token that's already there (an earlier quick encounter, the party).
  const occupied = scene.tokens.map((t) => ({ x: t.x, y: t.y, w: (Number(t.width) || 1) * size, h: (Number(t.height) || 1) * size }));
  spots = avoidOccupied(spots, occupied, { step: size * big, rect: canvas.dimensions?.sceneRect ?? null });
  const docs = [];
  const names = [];
  let i = 0;
  for (const [k, e] of want.entries()) {
    const actor = await worldActorFor(sources[k]);
    for (let n = 0; n < e.count; n++) docs.push((await actor.getTokenDocument({ ...spots[i++], hidden: true })).toObject());
    names.push(e.count > 1 ? `${actor.name} ×${e.count}` : actor.name);
  }
  if (canvas.scene?.id !== scene.id) throw new ActionError("CHANGED", "The scene changed in Foundry while the creatures were being prepared, so nothing was placed.");
  const created = await scene.createEmbeddedDocuments("Token", docs);
  return { placed: created.length, names, tokenIds: created.map((t) => t.id), sceneId: scene.id };
}

export const ENCOUNTER_ACTIONS = {
  /** Monsters matching a search: world NPC actors first, then Actor compendiums. */
  "encounter.search": async ({ query = "", limit = 30 }) => {
    const words = String(query).toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return { results: [] };
    const hit = (name) => { const n = String(name).toLowerCase(); return words.every((w) => n.includes(w)); };
    const want = Math.min(60, Number(limit) || 30);
    const max = want * 3;
    const out = [];
    for (const a of game.actors) {
      if (out.length >= max) break;
      if (isMonster(a.type) && hit(a.name)) out.push({ uuid: a.uuid, name: a.name, img: absUrl(a.img), challenge: challengeOf(a)?.label ?? null, source: "World" });
    }
    for (const pack of game.packs.filter((p) => p.documentName === "Actor")) {
      if (out.length >= max) break;
      for (const e of await packIndex(pack)) {
        if (out.length >= max) break;
        if (isMonster(e.type) && hit(e.name)) out.push({ uuid: e.uuid ?? `Compendium.${pack.collection}.Actor.${e._id}`, name: e.name, img: absUrl(e.img), challenge: challengeOf(e)?.label ?? null, source: pack.title });
      }
    }
    return { results: rankHits(out, words.join(" ")).slice(0, want) };
  },

  /**
   * Place creatures hidden on the viewed scene: entries [{ uuid, count }], centred on the GM's view.
   * sceneId: the scene the deck was showing (refused if Foundry has moved on). opId: the same placement asked again
   * (a double tap, a retry after a time-out) is done once. Returns { placed, names, tokenIds, sceneId }.
   */
  "encounter.place": ({ entries, sceneId, opId }) => {
    const key = opId ? String(opId).slice(0, 40) : null;
    if (key && placements.has(key)) return placements.get(key);
    const p = place({ entries, sceneId });
    if (key) { placements.set(key, p); p.catch(() => placements.delete(key)); setTimeout(() => placements.delete(key), 10 * 60_000); }
    return p;
  },
};
