// Setup wizard support (setup.inspect: what this world has, so the deck can suggest pages).
// Read-only: counts and names, never the layout (the deck owns that and builds the pages itself).
import { deckCombat } from "./combatPick.js";
import { partyActors, partySource } from "./state.js";
import { getAdapter } from "./systems/index.js";
import { absUrl, isActive } from "./compat.js";
import { ActionError } from "./errors.js";
import { MODULE_ID } from "./constants.js";
import { capabilities, hasFxmaster, hasSequencer, weatherState, searchEffects } from "./integrations.js";

export const SETUP_LIMITS = { scenes: 60, effects: 8, checks: 30 };

/** Common Sequencer effects worth a key, found by a search word in whatever packs are installed (JB2A, psfx…). */
const EFFECT_WORDS = [
  ["Explosion", "explosion"], ["Healing", "healing"], ["Fire", "fire"], ["Lightning", "lightning"],
  ["Smoke", "smoke"], ["Ice", "ice"], ["Darkness", "darkness"], ["Magic circle", "magic_signs circle"],
];
/** With JB2A installed: a spell-effects page grouped the way GMs reach for them. [group, label, search words]. */
const JB2A_GROUPS = [
  ["Healing and buffs", [["Cure wounds", "cure_wounds"], ["Healing burst", "healing_generic burst"], ["Bless", "bless"], ["Shield", "shield_spell"], ["Aura", "aura"], ["Sacred flame", "sacred_flame"]]],
  ["Attacks", [["Fire bolt", "fire_bolt"], ["Magic missile", "magic_missile"], ["Eldritch blast", "eldritch_blast"], ["Arrow", "arrow physical"], ["Lightning bolt", "lightning_bolt"], ["Ray of frost", "ray_of_frost"]]],
  ["Area and big moments", [["Fireball", "fireball explosion"], ["Explosion", "explosion"], ["Thunderwave", "thunderwave"], ["Darkness", "darkness"], ["Misty step", "misty_step"], ["Blood splatter", "blood_splatter"]]],
];
/** Optional modules the wizard knows about (the deck has the descriptions). */
const KNOWN_MODULES = ["sequencer", "jb2a_patreon", "JB2A_DnD5e", "fxmaster", "monks-active-tiles", "monks-tokenbar", "item-piles", "dfreds-convenient-effects", "tagger",
  "breaktime", "monks-enhanced-journal", "tokenmagic", "scene-transitions", "monks-common-display", "syrinscape-control", "foundryvtt-simple-calendar",
  "foundryvtt-simple-calendar-reborn", "seasons-and-stars", "midi-qol", "dice-so-nice"];

const size = (c) => (c == null ? 0 : typeof c.size === "number" ? c.size : Array.isArray(c) ? c.length : c.contents?.length ?? 0);
const count = (c, fn) => (c ? (c.filter ? c.filter(fn).length : 0) : 0);

function sceneInfo(s) {
  return {
    id: s.id, name: s.name, ...(s.navName && s.navName !== s.name ? { navName: s.navName } : {}), active: !!s.active, viewed: s.id === canvas?.scene?.id,
    doors: count(s.walls, (w) => (w.door ?? 0) > 0), lights: size(s.lights), notes: size(s.notes), sounds: size(s.sounds), tiles: size(s.tiles),
  };
}

/** Viewed and active scenes first, then the ones in the navigation bar, then the rest by name. */
function sceneList() {
  const rank = (s) => (s.id === canvas?.scene?.id ? 0 : s.active ? 1 : s.navigation ? 2 : 3);
  return game.scenes.contents
    .slice()
    .sort((a, b) => rank(a) - rank(b) || String(a.name).localeCompare(String(b.name), undefined, { numeric: true }))
    .slice(0, SETUP_LIMITS.scenes)
    .map(sceneInfo);
}

/** Skill / save names the party can roll, without modifiers (system-neutral: whatever the adapter reports). */
function partyChecks(actors) {
  const actor = actors[0];
  if (!actor) return null;
  let c = {};
  try { c = getAdapter().checks(actor) ?? {}; } catch (e) { console.warn("Touch Deck | checks failed", e); return null; }
  const strip = (list = [], kind) => list.slice(0, SETUP_LIMITS.checks).map((x) => ({ kind: x.kind ?? kind, key: x.key, label: x.label }));
  return {
    skills: strip(c.skills, "skill"),
    saves: strip(c.saves, "save"),
    other: strip((c.other ?? []).filter((x) => x.kind === "perception"), "perception"),
  };
}

/** JB2A spell effects by group (only entries that exist in this world's Sequencer database). */
function jb2aGroups() {
  if (!hasSequencer() || !(isActive("jb2a_patreon") || isActive("JB2A_DnD5e"))) return null;
  const out = [];
  const seen = new Set();
  for (const [group, items] of JB2A_GROUPS) {
    const found = [];
    for (const [label, words] of items) {
      try {
        const hit = searchEffects({ query: words, limit: 30 }).results.find((r) => !r.sound && !seen.has(r.path) && /jb2a/i.test(r.path));
        if (hit) { seen.add(hit.path); found.push({ label, path: hit.path }); }
      } catch { /* database not ready */ }
    }
    if (found.length) out.push({ group, effects: found });
  }
  return out.length ? out : null;
}

function effectList() {
  if (!hasSequencer()) return null;
  const out = [];
  const seen = new Set();
  for (const [label, words] of EFFECT_WORDS) {
    try {
      const hit = searchEffects({ query: words, limit: 20 }).results.find((r) => !r.sound && !seen.has(r.path));
      if (hit) { seen.add(hit.path); out.push({ label, path: hit.path }); }
    } catch { /* database not ready */ }
    if (out.length >= SETUP_LIMITS.effects) break;
  }
  return out;
}

async function journalCount() {
  const { isInternalJournal } = await import("./actions.js"); // lazy: actions.js imports this file
  return count(game.journal, (j) => !isInternalJournal(j));
}

export const SETUP_ACTIONS = {
  /** The GM's party: these actors, in this order (empty list = go back to working it out). */
  "party.set": async ({ actorIds }) => {
    if (!Array.isArray(actorIds) || actorIds.length > 16) throw new ActionError("BAD_PARAMS", "actorIds must be a list of up to 16 actor ids");
    const actors = actorIds.map((id) => game.actors.get(id)).filter(Boolean);
    if (actors.length !== actorIds.length) throw new ActionError("NOT_FOUND", "One of those characters isn't in this world");
    await game.settings.set(MODULE_ID, "partyActorIds", actors.map((a) => a.id));
    Hooks.callAll("foundry-touch-deck.refresh", "party");
    return { party: actors.map((a) => a.name), source: partySource() };
  },
  /** What this world has: counts, scenes, party check names, weather presets and a few effects. */
  "setup.inspect": async () => {
    const party = partyActors();
    const hotbar = Object.values(game.user?.hotbar ?? {}).filter((id) => game.macros.get(id)).length;
    let weather = null;
    if (hasFxmaster()) {
      try { weather = { presets: (await weatherState()).presets }; } catch (e) { console.warn("Touch Deck | weather presets", e); }
    }
    const combat = deckCombat();
    const partyIds = new Set(party.map((a) => a.id));
    let tmfxPresets = null;
    try {
      const T = globalThis.TokenMagic;
      if (isActive("tokenmagic") && T) tmfxPresets = (T.getPresets?.("tmfx-main") ?? T.getPresets?.() ?? []).map((p) => (typeof p === "string" ? p : p?.name)).filter(Boolean).slice(0, 60);
    } catch { tmfxPresets = null; }
    return {
      world: { id: game.world.id, title: game.world.title },
      modules: KNOWN_MODULES.map((id) => { const m = game.modules.get(id); return m ? { id, active: !!m.active, title: m.title ?? id, version: m.version ?? null } : null; }).filter(Boolean),
      characters: game.actors.filter((a) => a.type === "character").slice(0, 80).map((a) => ({
        id: a.id, name: a.name, img: absUrl(a.img), inParty: partyIds.has(a.id), owned: !!a.hasPlayerOwner,
        player: game.users.find((u) => !u.isGM && u.character?.id === a.id)?.name ?? null,
      })),
      partySource: partySource(),
      jb2a: jb2aGroups(),
      tmfxPresets,
      system: { id: game.system.id, version: game.system.version, title: game.system.title ?? game.system.id },
      capabilities: capabilities(),
      combat: combat ? { active: true, started: !!combat.started, combatants: size(combat.combatants) } : { active: false, started: false, combatants: 0 },
      counts: {
        playlists: size(game.playlists),
        playlistsWithTracks: count(game.playlists, (p) => size(p.sounds) > 0),
        scenes: size(game.scenes),
        macros: size(game.macros),
        hotbar,
        tables: size(game.tables),
        party: party.length,
        journals: await journalCount(),
      },
      scenes: sceneList(),
      checks: partyChecks(party),
      weather,
      effects: effectList(),
    };
  },
};
