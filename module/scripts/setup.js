// Setup wizard support (setup.inspect: what this world has, so the deck can suggest pages).
// Read-only: counts and names, never the layout (the deck owns that and builds the pages itself).
import { partyActors } from "./state.js";
import { getAdapter } from "./systems/index.js";
import { capabilities, hasFxmaster, hasSequencer, weatherState, searchEffects } from "./integrations.js";

export const SETUP_LIMITS = { scenes: 60, effects: 8, checks: 30 };

/** Common Sequencer effects worth a key, found by a search word in whatever packs are installed (JB2A, psfx…). */
const EFFECT_WORDS = [
  ["Explosion", "explosion"], ["Healing", "healing"], ["Fire", "fire"], ["Lightning", "lightning"],
  ["Smoke", "smoke"], ["Ice", "ice"], ["Darkness", "darkness"], ["Magic circle", "magic_signs circle"],
];

const size = (c) => (c == null ? 0 : typeof c.size === "number" ? c.size : Array.isArray(c) ? c.length : c.contents?.length ?? 0);
const count = (c, fn) => (c ? (c.filter ? c.filter(fn).length : 0) : 0);

function sceneInfo(s) {
  return {
    id: s.id, name: s.navName || s.name, active: !!s.active, viewed: s.id === canvas?.scene?.id,
    doors: count(s.walls, (w) => (w.door ?? 0) > 0), lights: size(s.lights), notes: size(s.notes), sounds: size(s.sounds), tiles: size(s.tiles),
  };
}

/** Viewed and active scenes first, then the ones in the navigation bar, then the rest by name. */
function sceneList() {
  const rank = (s) => (s.id === canvas?.scene?.id ? 0 : s.active ? 1 : s.navigation ? 2 : 3);
  return game.scenes.contents
    .slice()
    .sort((a, b) => rank(a) - rank(b) || String(a.navName || a.name).localeCompare(String(b.navName || b.name)))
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
  /** What this world has: counts, scenes, party check names, weather presets and a few effects. */
  "setup.inspect": async () => {
    const party = partyActors();
    const hotbar = Object.values(game.user?.hotbar ?? {}).filter((id) => game.macros.get(id)).length;
    let weather = null;
    if (hasFxmaster()) {
      try { weather = { presets: (await weatherState()).presets }; } catch (e) { console.warn("Touch Deck | weather presets", e); }
    }
    const combat = game.combat;
    return {
      system: { id: game.system.id, version: game.system.version, title: game.system.title ?? game.system.id },
      capabilities: capabilities(),
      combat: combat ? { active: true, started: !!combat.started, combatants: size(combat.combatants) } : { active: false, started: false, combatants: 0 },
      counts: {
        playlists: size(game.playlists),
        playlistsWithTracks: count(game.playlists, (p) => size(p.sounds) > 0),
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
