// Builds the JSON state the deck renders. `build(keys)` returns only the requested slices.
import { deckCombat } from "./combatPick.js";
import { absUrl, stripHtml } from "./compat.js";
import { getAdapter } from "./systems/index.js";
import { capabilities, tagsOf, isActiveTile, hasMatt, convenientEffects, pileStatus, onBreak } from "./integrations.js";
import { MODULE_ID, PROTOCOL_VERSION, MODULE_VERSION } from "./constants.js";
import { worldTime } from "./time.js";
import { bossInfo } from "./combat.js";
import { timersOn } from "./timers.js";
import { midiPending, displayState, slideshows } from "./extras.js";
import { pileContents } from "./loot.js";
import { watchedIds } from "./watch.js";
import { sketchRev } from "./sketch.js";
import { buildTrapPrompts } from "./traps.js";

const DOOR_STATE = { 0: "closed", 1: "open", 2: "locked" };

export const ALL_KEYS = ["meta", "scene", "scenes", "tokens", "selected", "selPos", "targets", "statuses", "hotbar", "combat", "doors", "lights", "sounds", "playlists", "tiles", "regions", "macros", "party", "gm", "chat", "sketch", "trapPrompts"];

/** Rolling performance counters, readable via the `debug.stats` action. */
export const stats = { builds: {}, emits: 0, emitBytes: 0, since: Date.now() };

export function build(keys = ALL_KEYS) {
  const out = {};
  for (const k of new Set(keys)) {
    const t0 = performance.now();
    try { Object.assign(out, BUILDERS[k]?.() ?? {}); }
    catch (e) { console.error(`Touch Deck | failed to build "${k}"`, e); }
    const s = (stats.builds[k] ??= { n: 0, ms: 0, max: 0 });
    const dt = performance.now() - t0;
    s.n++; s.ms += dt; s.max = Math.max(s.max, dt);
  }
  return out;
}

const scene = () => canvas?.scene ?? null;

const center = (wall) => {
  const [x1, y1, x2, y2] = wall.c;
  return { x: (x1 + x2) / 2, y: (y1 + y2) / 2 };
};

/** Map pins (Notes) give placeables human names: "Door · Throne Room". */
function noteIndex(s) {
  return (s.notes ?? []).map((n) => ({
    x: n.x, y: n.y,
    label: (n.text || n.label || game.journal.get(n.entryId)?.pages?.get(n.pageId)?.name || game.journal.get(n.entryId)?.name || "").trim(),
  })).filter((n) => n.label);
}
function nearestNote(notes, p, maxGrid = 10) {
  const maxPx = maxGrid * canvas.grid.size;
  let best = null, bestD = Infinity;
  for (const n of notes) {
    const d = Math.hypot(n.x - p.x, n.y - p.y);
    if (d < bestD && d <= maxPx) { best = n; bestD = d; }
  }
  return best?.label ?? null;
}
/** Fallback when there's no note nearby: compass area of the scene ("NW", "Center"). */
function compass(p) {
  const r = canvas.dimensions?.sceneRect ?? { x: 0, y: 0, width: canvas.dimensions?.width ?? 1, height: canvas.dimensions?.height ?? 1 };
  const fx = (p.x - r.x) / r.width, fy = (p.y - r.y) / r.height;
  const v = fy < 1 / 3 ? "N" : fy > 2 / 3 ? "S" : "";
  const h = fx < 1 / 3 ? "W" : fx > 2 / 3 ? "E" : "";
  return v + h || "Center";
}
/**
 * Human labels for doors/lights: a tag wins; otherwise "<Kind> · <area>" where area is the nearest
 * map note (or compass area). When several share kind and area they are numbered in reading order
 * (top-left to bottom-right): "Door 1 · O2.1", "Door 2 · O2.1".
 * items: [{ kind, tags, area, x, y }] -> labels in the same order.
 */
export function placeLabels(items, rowPx = 100) {
  const groups = new Map();
  items.forEach((it, i) => {
    if (it.tags?.[0]) return;
    const key = `${it.kind}\u0000${it.area}`;
    (groups.get(key) ?? groups.set(key, []).get(key)).push(i);
  });
  const labels = items.map((it) => it.tags?.[0] ?? `${it.kind} · ${it.area}`);
  for (const idx of groups.values()) {
    if (idx.length < 2) continue;
    const row = (i) => Math.round(items[i].y / rowPx);
    idx.sort((a, b) => row(a) - row(b) || items[a].x - items[b].x || items[a].y - items[b].y);
    idx.forEach((i, n) => { labels[i] = `${items[i].kind} ${n + 1} · ${items[i].area}`; });
  }
  return labels;
}

/**
 * Foundry's combat tracker setting "Skip Defeated" (core.combatTrackerConfig). Combat#nextTurn only
 * skips defeated combatants when this is on, so the deck's "Next" marker follows the same rule.
 */
function combatSkipsDefeated() {
  try {
    const key = globalThis.Combat?.CONFIG_SETTING ?? "combatTrackerConfig";
    return !!game.settings.get("core", key)?.skipDefeated;
  } catch { return false; }
}

/** Token id for a roll target uuid: "Scene.s.Token.t[.Actor.a]" -> t; "Actor.a" -> that actor's token on the viewed scene. */
function targetTokenId(uuid) {
  if (typeof uuid !== "string") return null;
  const m = uuid.match(/(?:^|\.)Token\.([^.]+)/);
  if (m) return canvas?.tokens?.get?.(m[1]) ? m[1] : null;
  const a = uuid.match(/^Actor\.([^.]+)$/);
  if (!a) return null;
  const toks = (canvas?.tokens?.placeables ?? []).filter((t) => t.actor?.id === a[1]);
  return (toks.find((t) => t.document?.actorLink) ?? toks[0])?.id ?? null;
}

/** dnd5e stores who a roll was aimed at on the message: flags.dnd5e.targets [{ name, uuid, ac }]. */
function messageTargets(m) {
  let list = null;
  try { list = m.getFlag?.("dnd5e", "targets"); } catch { list = null; }
  list ??= m.flags?.dnd5e?.targets;
  // dnd5e 5+ keeps them on the message data instead.
  if (!Array.isArray(list) || !list.length) { try { list = m.system?.targets ?? list; } catch { /* keep */ } }
  if (!Array.isArray(list)) return [];
  return list.slice(0, 20)
    .filter((t) => t && (t.uuid || t.name))
    .map((t) => ({ uuid: typeof t.uuid === "string" ? t.uuid : null, name: String(t.name ?? "?"), tokenId: targetTokenId(t.uuid) }));
}

/** Result text of a roll-table draw ("Dancer"), read from the card's result list. */
function drawnResults(m) {
  if (!m.flags?.core?.RollTable && !m.getFlag?.("core", "RollTable")) return [];
  const html = m.content ?? "";
  try {
    const doc = new DOMParser().parseFromString(html, "text/html");
    // Use the most specific match only: a result row (li) wraps its .result-text, so reading both doubled
    // every draw ("Dunder Dunder").
    let els = [];
    for (const sel of [".table-results .result-text", ".table-results li", ".table-result"]) {
      els = [...(doc.querySelectorAll?.(sel) ?? [])];
      if (els.length) break;
    }
    const undouble = (t) => { const h = t.length / 2; return t.length % 2 === 1 && t[Math.floor(h)] === " " && t.slice(0, Math.floor(h)) === t.slice(Math.ceil(h)) ? t.slice(0, Math.floor(h)) : t; };
    const texts = [...new Set(els.map((e) => undouble((e.textContent ?? "").replace(/\s+/g, " ").trim())).filter(Boolean))];
    if (texts.length) return texts.slice(0, 6).map((t) => clip(t, 160));
  } catch { /* fall through */ }
  const flat = stripHtml(html).replace(/\s+/g, " ").trim();
  return flat ? [clip(flat, 160)] : [];
}

/** The saving throw behind a damage card (spell DC, half on a save…), from the system adapter. */
function messageSave(m) {
  try { return getAdapter().messageSave(m) ?? null; } catch { return null; }
}

const CHAT_LIMIT = 40;
const clip = (s, n) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

/** One chat message for the deck's roll feed. `kind`: attack | damage | healing | check | roll | chat. */
function chatEntry(m) {
  const healing = CONFIG.DND5E?.healingTypes ?? {};
  const rolls = (m.rolls ?? []).filter((r) => typeof r?.total === "number").slice(0, 8).map((r) => ({
    formula: r.formula, total: r.total,
    type: r.options?.type ?? null, properties: [...(r.options?.properties ?? [])],
    crit: !!r.isCritical, fumble: !!r.isFumble,
    damage: r.constructor?.name === "DamageRoll" || !!r.options?.type,
  }));
  // dnd5e 4+/5+ also marks the card itself with a message subtype ("attack", "damage", "save"…).
  const ROLL_TYPES = ["attack", "damage", "save", "check", "skill", "ability", "tool", "initiative", "death"];
  const flagType = m.flags?.dnd5e?.roll?.type ?? m.system?.roll?.type
    ?? (ROLL_TYPES.includes(m.type) ? m.type : null);
  const kind = !rolls.length ? "chat"
    : rolls.every((r) => r.type && r.type in healing) ? "healing"
    : flagType === "damage" || rolls.some((r) => r.damage) ? "damage"
    : flagType === "attack" ? "attack"
    : flagType ? "check" : "roll";
  const whisper = (m.whisper ?? []).map((id) => game.users.get(id)?.name).filter(Boolean);
  return {
    id: m.id,
    ts: m.timestamp ?? m._stats?.createdTime ?? null,
    author: (m.author ?? m.user)?.name ?? null,
    alias: m.alias ?? m.speaker?.alias ?? null,
    tokenId: m.speaker?.token ?? null,
    flavor: clip(stripHtml(m.flavor ?? "").replace(/\s+/g, " ").trim(), 160),
    text: rolls.length ? "" : clip(stripHtml(m.content ?? "").replace(/\s+/g, " ").trim(), 280),
    rolls, kind, whisper, blind: !!m.blind,
    targets: messageTargets(m),
    drawn: drawnResults(m),
    save: kind === "damage" ? messageSave(m) : null,
    midi: midiPending(m),
  };
}

/** Everything the deck can toggle on a token: [{ id, name, img, kind: "status" | "dfreds" }].
 *  Core statuses come first and win when both lists carry the same name. */
function statusCatalog() {
  const out = [];
  const seen = new Set();
  const add = (id, rawName, img, kind) => {
    const name = game.i18n?.localize?.(rawName) || rawName;
    const key = String(name).toLowerCase();
    if (!name || seen.has(key)) return;
    seen.add(key);
    out.push({ id, name, img: absUrl(img), kind });
  };
  for (const s of Object.values(CONFIG.statusEffects ?? {})) add(s.id, s.name ?? s.label ?? s.id, s.img ?? s.icon, "status");
  for (const e of convenientEffects()) add(e.id, e.name, e.img, "dfreds");
  return out;
}

const BUILDERS = {
  meta: () => ({
    world: { id: game.world.id, title: game.world.title },
    system: { id: game.system.id, version: game.system.version },
    foundry: game.version,
    module: MODULE_VERSION,
    protocol: PROTOCOL_VERSION,
    capabilities: capabilities(),
    saveOptions: (() => { try { return getAdapter().saveOptions() ?? []; } catch { return []; } })(),
  }),

  scene: () => {
    const s = scene();
    return {
      scene: s && {
        id: s.id,
        name: s.navName || s.name,
        darkness: s.environment?.darknessLevel ?? 0,
        gridUnits: s.grid?.units ?? "ft",
        gridSize: canvas.grid?.size ?? 100,
        gridDistance: canvas.grid?.distance ?? 5,
        active: s.active,
      },
    };
  },

  // Every scene in the world (big campaigns keep most of theirs in folders, out of the navigation bar):
  // the navigation bar's first, in its order, then the rest by folder and name. nav and folder let the deck group them.
  scenes: () => {
    const viewed = canvas?.scene?.id;
    const inNav = (s) => !!(s.navigation || s.active || s.id === viewed);
    const byName = (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true });
    // "Chapter 2 / 1st Level": a sub-folder's name alone often says little.
    const folderPath = (f) => (f ? [...(f.ancestors ?? [])].reverse().map((x) => x.name).concat(f.name).join(" / ") : null);
    const nav = game.scenes.contents.filter(inNav).sort((a, b) => (a.navOrder ?? a.sort ?? 0) - (b.navOrder ?? b.sort ?? 0));
    const rest = game.scenes.contents.filter((s) => !inNav(s))
      .sort((a, b) => (folderPath(a.folder) ?? "").localeCompare(folderPath(b.folder) ?? "", undefined, { numeric: true }) || byName(a, b));
    return {
      scenes: [...nav, ...rest].slice(0, 600).map((s) => ({
        id: s.id, name: s.navName || s.name, active: s.active, viewed: s.id === viewed, thumb: absUrl(s.thumb),
        nav: inNav(s), folder: folderPath(s.folder),
      })),
    };
  },

  tokens: () => {
    const placeables = canvas?.tokens?.placeables ?? [];
    const adapter = getAdapter();
    return {
      tokens: placeables.slice(0, 300).map((t) => {
        const hp = t.actor ? adapter.hp(t.actor, t) : null;
        return {
          id: t.id, name: t.name, img: absUrl(t.document.texture?.src ?? t.actor?.img),
          hidden: t.document.hidden, disposition: t.document.disposition,
          pc: !!t.actor?.hasPlayerOwner, type: t.actor?.type ?? null, actorId: t.actor?.id ?? null,
          hp: hp ? [hp.value, hp.max] : null, // compact: [value, max] for key HP bars
        };
      }),
    };
  },

  /** A counter: the Sketch tab reloads its map when it changes (drawings, sketched walls, token moves). */
  sketch: () => ({ sketchRev: sketchRev() }),
  trapPrompts: () => ({ trapPrompts: buildTrapPrompts() }),

  /** Just the selected tokens' centers: tiny, so token movement doesn't rebuild heavy slices. The deck computes distances. */
  selPos: () => ({ selPos: (canvas?.tokens?.controlled ?? []).map((t) => ({ x: Math.round(t.center.x), y: Math.round(t.center.y) })) }),

  /** Tokens the GM is targeting right now (Midi-QOL, Sequencer "at target" and AutoAnimations read these). */
  targets: () => ({
    targets: numberSameNames([...(game.user?.targets ?? [])].map((t) => ({ id: t.id, name: t.name, img: absUrl(t.document?.texture?.src ?? t.actor?.img) })), (t) => t.id),
  }),

  /** Everything the deck can toggle on a token (system statuses, plus DFReds effects when active). */
  statuses: () => ({ statuses: statusCatalog() }),

  /** The GM's own Foundry macro hotbar (5 pages of 10 slots), so those macros are one tap away. */
  hotbar: () => ({
    hotbar: Object.entries(game.user?.hotbar ?? {})
      .map(([slot, id]) => {
        const m = game.macros.get(id);
        return m ? { slot: Number(slot), id: m.id, name: m.name, img: absUrl(m.img) } : null;
      })
      .filter(Boolean)
      .sort((a, b) => a.slot - b.slot),
  }),

  selected: () => {
    const adapter = getAdapter();
    const card = (t) => { const pile = pileStatus(t); return { ...adapter.summarize(t), pile: pile && { ...pile, ...pileContents(t.document) } }; };
    const controlled = (canvas?.tokens?.controlled ?? []).slice(0, 8);
    // Tokens a deck has locked its Token tab to (watch.js), when they aren't selected anyway.
    const mine = new Set(controlled.map((t) => t.id));
    const watched = [...watchedIds()].filter((id) => !mine.has(id)).map((id) => canvas?.tokens?.get(id)).filter((t) => t?.actor).slice(0, 8);
    return { selected: controlled.map(card), watched: watched.map(card) };
  },

  combat: () => {
    const c = deckCombat();
    if (!c) return { combat: null };
    return {
      combat: {
        id: c.id,
        round: c.round,
        turn: c.turn,
        started: c.started,
        current: c.combatant?.id ?? null,
        skipDefeated: combatSkipsDefeated(),
        combatants: numberSameNames(c.turns.map((x) => {
          let hp = null;
          try { hp = x.actor ? getAdapter().hp(x.actor, x.token?.object ?? null) : null; } catch { hp = null; }
          return {
            id: x.id, name: x.name, img: absUrl(x.img ?? x.token?.texture?.src), initiative: x.initiative,
            defeated: x.isDefeated, hidden: x.hidden, tokenId: x.tokenId, isNPC: !isPlayerCharacter(x.actor),
            down: !!hp && hp.max > 0 && hp.value <= 0,
            boss: bossInfo(x.actor), reaction: !!x.flags?.[MODULE_ID]?.reaction, delayed: !!x.flags?.[MODULE_ID]?.delayed,
            concentrating: !!x.actor?.statuses?.has?.("concentrating"),
            timers: (() => { try { return timersOn(x.actor, 4, c.turns.length); } catch { return []; } })(),
          };
        }), (x) => x.tokenId ?? x.id),
      },
    };
  },

  doors: () => {
    const s = scene();
    if (!s) return { doors: [] };
    const notes = noteIndex(s);
    const doors = s.walls.filter((w) => w.door > 0).map((w) => {
      const c = center(w);
      const tags = tagsOf(w);
      const secret = w.door === CONST.WALL_DOOR_TYPES.SECRET;
      return {
        id: w.id,
        type: secret ? "secret" : "door",
        state: DOOR_STATE[w.ds] ?? "closed",
        kind: secret ? "Secret door" : "Door",
        area: nearestNote(notes, c) ?? compass(c),
        tags, x: Math.round(c.x), y: Math.round(c.y),
      };
    });
    const labels = placeLabels(doors, canvas.grid?.size ?? 100);
    return { doors: doors.map(({ kind, area, ...d }, i) => ({ ...d, label: labels[i] })) };
  },

  lights: () => {
    const s = scene();
    if (!s) return { lights: [], lightGroups: [] };
    const groups = new Map(); // Tagger tags / deck group flags
    const areas = new Map(); // automatic: lights grouped by their nearest map note
    const add = (map, name, on) => {
      const g = map.get(name) ?? { name, count: 0, onCount: 0 };
      g.count++; if (on) g.onCount++;
      map.set(name, g);
    };
    const notes = noteIndex(s);
    const lights = s.lights.map((l) => {
      const tags = tagsOf(l);
      const on = !l.hidden;
      const area = nearestNote(notes, l);
      for (const t of tags) add(groups, t, on);
      if (area) add(areas, area, on);
      return { id: l.id, on, tags, area, x: Math.round(l.x), y: Math.round(l.y) };
    });
    const labels = placeLabels(lights.map((l) => ({ kind: "Light", tags: l.tags, area: l.area ?? compass(l), x: l.x, y: l.y })), canvas.grid?.size ?? 100);
    lights.forEach((l, i) => { l.label = labels[i]; });
    const summarize = (map, kind) => [...map.values()]
      .map((g) => ({ name: g.name, kind, count: g.count, on: g.onCount === g.count ? true : g.onCount === 0 ? false : "mixed" }))
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    const lightGroups = [...summarize(groups, "tag"), ...summarize(areas, "area")];
    return { lights, lightGroups };
  },

  sounds: () => {
    const s = scene();
    return { sounds: s ? s.sounds.map((a, i) => ({ id: a.id, on: !a.hidden, label: tagsOf(a)[0] ?? (a.path?.split("/").pop()?.replace(/\.\w+$/, "") || `Sound ${i + 1}`) })) : [] };
  },

  playlists: () => ({
    playlists: game.playlists.contents
      // By name only: playing-first order is the deck's job, so starting a track changes one item (a small
      // state.diff), not the order of the whole list (big worlds have hundreds of playlists).
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))
      .map((p) => ({ id: p.id, name: p.name, playing: p.playing, sounds: p.sounds.contents.map((t) => ({ id: t.id, name: t.name, playing: t.playing, volume: typeof t.volume === "number" ? Math.round(t.volume * 100) / 100 : null })) })),
  }),

  tiles: () => {
    const s = scene();
    if (!s || !hasMatt()) return { tiles: [] };
    return {
      tiles: s.tiles.filter(isActiveTile).map((t, i) => {
        const f = t.flags["monks-active-tiles"];
        return { id: t.id, label: f.name || tagsOf(t)[0] || `Tile ${i + 1}`, img: absUrl(t.texture?.src), active: f.active !== false };
      }),
    };
  },

  regions: () => {
    const s = scene();
    if (!s?.regions) return { regions: [] };
    return {
      regions: s.regions.filter((r) => (r.behaviors?.size ?? 0) > 0).map((r) => {
        const b = r.bounds ?? r.object?.bounds;
        return {
          id: r.id, name: r.name, color: r.color?.css ?? String(r.color ?? "#888"), hidden: !!r.hidden,
          x: b ? Math.round(b.x + b.width / 2) : null, y: b ? Math.round(b.y + b.height / 2) : null,
          behaviors: r.behaviors.contents.map((x) => ({
            id: x.id, name: x.name || game.i18n.localize(CONFIG.RegionBehavior?.typeLabels?.[x.type] ?? x.type), type: x.type, disabled: x.disabled,
          })),
        };
      }),
    };
  },

  /** The player characters, for the Party (GM screen) view. */
  party: () => ({ party: partyActors().map(partyEntry) }),

  /** The last chat messages, newest first, as plain data (never HTML): what every roll produced. */
  chat: () => ({ chat: (game.messages?.contents ?? []).slice(-CHAT_LIMIT).reverse().map(chatEntry) }),

  /** World-level GM controls: pause state and roll tables. */
  gm: () => ({
    gm: {
      paused: !!game.paused,
      onBreak: onBreak(),
      time: worldTime(),
      display: displayState(),
      slideshows: slideshows(),
      canRest: (() => { try { return getAdapter().canRest(); } catch { return false; } })(),
      tables: game.tables.contents.sort((a, b) => a.name.localeCompare(b.name)).slice(0, 300)
        .map((t) => ({ id: t.id, name: t.name, img: absUrl(t.img), folder: t.folder?.name ?? null })),
    },
  }),

  macros: () => ({
    macros: game.macros.contents.sort((a, b) => a.name.localeCompare(b.name)).slice(0, 300).map((m) => ({ id: m.id, name: m.name, img: absUrl(m.img) })),
  }),
};

/** Party = characters assigned to players; falls back to all player-owned characters. */
/**
 * Is this actor a player character? Foundry's own test is "owned by a player account", which
 * misses PCs in prep/test worlds where nobody has been given ownership yet. We also count
 * player-type actors ("character" in dnd5e/pf2e) and characters assigned to any user.
 */
/**
 * Three "Goblin"s in a list are impossible to tell apart: number them ("Goblin 1", "Goblin 2"). The numbers
 * follow a stable key (the token id), not the list order, so they don't swap when initiative re-sorts. Pure.
 */
export function numberSameNames(items, keyOf) {
  const groups = new Map();
  for (const it of items) groups.set(it.name, [...(groups.get(it.name) ?? []), it]);
  const nth = new Map();
  for (const list of groups.values()) {
    if (list.length < 2) continue;
    [...list].sort((a, b) => String(keyOf(a)).localeCompare(String(keyOf(b)))).forEach((it, i) => nth.set(it, i + 1));
  }
  return items.map((it) => (nth.has(it) ? { ...it, name: `${it.name} ${nth.get(it)}` } : it));
}

/** At 0 HP or dead: can't make checks (death saves aside). */
export function isDown(actor) {
  if (!actor) return false;
  if (actor.statuses?.has?.("dead")) return true;
  try { const hp = getAdapter().hp(actor, null); return !!hp && hp.max > 0 && hp.value <= 0; } catch { return false; }
}

export function isPlayerCharacter(actor) {
  if (!actor) return false;
  if (actor.hasPlayerOwner) return true;
  if (actor.type === "character") return true;
  return game.users.some((u) => !u.isGM && u.character?.id === actor.id);
}

/** Actor ids the GM chose as the party (empty when they haven't). */
export function chosenPartyIds() {
  try { const v = game.settings.get(MODULE_ID, "partyActorIds"); return Array.isArray(v) ? v.filter((x) => typeof x === "string") : []; } catch { return []; }
}

/** Where the party list comes from, in words for the wizard and the debug report. */
export function partySource() {
  if (chosenPartyIds().some((id) => game.actors.get(id))) return "chosen";
  if (game.users.some((u) => !u.isGM && u.character)) return "assigned";
  if (game.actors.some((a) => a.type === "character" && a.hasPlayerOwner)) return "owned";
  return "scene";
}

/** Guessing only: a "character" with no hit points is a prop (a chest, a pantry), not a party member. */
function looksLikeAHero(actor) {
  let hp = null;
  try { hp = getAdapter().hp(actor, null); } catch { hp = null; }
  return !hp || (Number(hp.max) || 0) > 0;
}

export function partyActors() {
  // 1. The GM's own choice wins (stable across scenes).
  const chosen = chosenPartyIds().map((id) => game.actors.get(id)).filter(Boolean);
  if (chosen.length) return chosen.slice(0, 16);
  const players = game.users.filter((u) => !u.isGM);
  const assigned = new Map();
  for (const u of players) if (u.character) assigned.set(u.character.id, u.character);
  // Player-owned characters with a token on the viewed scene also count (e.g. a sidekick).
  for (const t of canvas?.tokens?.placeables ?? []) {
    const a = t.actor;
    if (a?.type === "character" && a.hasPlayerOwner && !assigned.has(a.id) && t.document.actorLink) assigned.set(a.id, game.actors.get(a.id) ?? a);
  }
  if (assigned.size) return [...assigned.values()].slice(0, 16);
  const owned = game.actors.filter((a) => a.type === "character" && a.hasPlayerOwner && looksLikeAHero(a));
  if (owned.length) return owned.slice(0, 16);
  // Nobody assigned or owning anything yet (fresh/test world): PCs with a token on this scene.
  const onScene = new Map();
  for (const t of canvas?.tokens?.placeables ?? []) {
    if (t.actor?.type !== "character" || t.document?.hidden || !looksLikeAHero(t.actor)) continue;
    onScene.set(t.actor.id, game.actors.get(t.actor.id) ?? t.actor);
  }
  return [...onScene.values()].slice(0, 16);
}

function partyEntry(a) {
  const adapter = getAdapter();
  const tok = canvas?.tokens?.placeables.find((t) => t.actor?.id === a.id && t.document.actorLink) ?? null;
  const players = game.users.filter((u) => !u.isGM);
  const user = players.find((u) => u.character?.id === a.id) ?? players.find((u) => a.testUserPermission?.(u, "OWNER"));
  const hp = adapter.hp(a, tok);
  let info = {};
  try { info = adapter.partyInfo(a) ?? {}; } catch (e) { console.warn("Touch Deck | partyInfo failed", a.name, e); }
  return {
    id: a.id, name: a.name, img: absUrl(a.img), tokenId: tok?.id ?? null,
    player: user?.name ?? null, online: !!user?.active,
    hp: hp ? [hp.value, hp.max, hp.temp || 0] : null,
    ac: adapter.ac(a), subtitle: adapter.subtitle(a),
    conditions: adapter.conditions(a).map((c) => c.label),
    passives: [], ...info,
  };
}
