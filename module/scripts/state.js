// Builds the JSON state the deck renders. `build(keys)` returns only the requested slices.
import { absUrl } from "./compat.js";
import { getAdapter } from "./systems/index.js";
import { capabilities, tagsOf, isActiveTile, hasMatt } from "./integrations.js";
import { MODULE_ID, PROTOCOL_VERSION } from "./constants.js";

const DOOR_STATE = { 0: "closed", 1: "open", 2: "locked" };

export const ALL_KEYS = ["meta", "scene", "scenes", "selected", "combat", "doors", "lights", "sounds", "playlists", "tiles", "regions", "macros"];

export function build(keys = ALL_KEYS) {
  const out = {};
  for (const k of new Set(keys)) {
    try { Object.assign(out, BUILDERS[k]?.() ?? {}); }
    catch (e) { console.error(`Touch Deck | failed to build "${k}"`, e); }
  }
  return out;
}

const scene = () => canvas?.scene ?? null;

function gridDistance(px) {
  const g = canvas.grid;
  return Math.round((px / g.size) * g.distance);
}
const center = (wall) => {
  const [x1, y1, x2, y2] = wall.c;
  return { x: (x1 + x2) / 2, y: (y1 + y2) / 2 };
};

const BUILDERS = {
  meta: () => ({
    world: { id: game.world.id, title: game.world.title },
    system: { id: game.system.id, version: game.system.version },
    foundry: game.version,
    module: game.modules.get(MODULE_ID)?.version,
    protocol: PROTOCOL_VERSION,
    capabilities: capabilities(),
  }),

  scene: () => {
    const s = scene();
    return {
      scene: s && {
        id: s.id,
        name: s.navName || s.name,
        darkness: s.environment?.darknessLevel ?? 0,
        gridUnits: s.grid?.units ?? "ft",
        active: s.active,
      },
    };
  },

  scenes: () => ({
    scenes: game.scenes.contents
      .filter((s) => s.navigation || s.active || s.id === canvas?.scene?.id)
      .sort((a, b) => (a.navOrder ?? a.sort ?? 0) - (b.navOrder ?? b.sort ?? 0))
      .map((s) => ({ id: s.id, name: s.navName || s.name, active: s.active, viewed: s.id === canvas?.scene?.id, thumb: absUrl(s.thumb) })),
  }),

  selected: () => {
    const adapter = getAdapter();
    return { selected: (canvas?.tokens?.controlled ?? []).slice(0, 8).map((t) => adapter.summarize(t)) };
  },

  combat: () => {
    const c = game.combat;
    if (!c) return { combat: null };
    return {
      combat: {
        id: c.id,
        round: c.round,
        turn: c.turn,
        started: c.started,
        current: c.combatant?.id ?? null,
        combatants: c.turns.map((x) => ({
          id: x.id, name: x.name, img: absUrl(x.img ?? x.token?.texture?.src), initiative: x.initiative,
          defeated: x.isDefeated, hidden: x.hidden, tokenId: x.tokenId, isNPC: x.isNPC,
        })),
      },
    };
  },

  doors: () => {
    const s = scene();
    if (!s) return { doors: [] };
    const sel = canvas.tokens.controlled.map((t) => t.center);
    let n = 0;
    const doors = s.walls.filter((w) => w.door > 0).map((w) => {
      const c = center(w);
      const tags = tagsOf(w);
      const dist = sel.length ? Math.min(...sel.map((p) => gridDistance(Math.hypot(p.x - c.x, p.y - c.y)))) : null;
      n++;
      return {
        id: w.id,
        type: w.door === CONST.WALL_DOOR_TYPES.SECRET ? "secret" : "door",
        state: DOOR_STATE[w.ds] ?? "closed",
        label: tags[0] ?? `${w.door === CONST.WALL_DOOR_TYPES.SECRET ? "Secret door" : "Door"} ${n}`,
        tags, x: Math.round(c.x), y: Math.round(c.y), dist,
      };
    });
    return { doors };
  },

  lights: () => {
    const s = scene();
    if (!s) return { lights: [], lightGroups: [] };
    const groups = new Map();
    const lights = s.lights.map((l, i) => {
      const tags = tagsOf(l);
      const on = !l.hidden;
      for (const t of tags) {
        const g = groups.get(t) ?? { name: t, count: 0, onCount: 0 };
        g.count++; if (on) g.onCount++;
        groups.set(t, g);
      }
      return { id: l.id, on, tags, label: tags[0] ? `${tags[0]} ${i + 1}` : `Light ${i + 1}`, x: l.x, y: l.y };
    });
    const lightGroups = [...groups.values()]
      .map((g) => ({ name: g.name, count: g.count, on: g.onCount === g.count ? true : g.onCount === 0 ? false : "mixed" }))
      .sort((a, b) => a.name.localeCompare(b.name));
    return { lights, lightGroups };
  },

  sounds: () => {
    const s = scene();
    return { sounds: s ? s.sounds.map((a, i) => ({ id: a.id, on: !a.hidden, label: tagsOf(a)[0] ?? (a.path?.split("/").pop()?.replace(/\.\w+$/, "") || `Sound ${i + 1}`) })) : [] };
  },

  playlists: () => ({
    playlists: game.playlists.contents
      .sort((a, b) => (b.playing - a.playing) || a.name.localeCompare(b.name))
      .map((p) => ({ id: p.id, name: p.name, playing: p.playing, sounds: p.sounds.contents.map((t) => ({ id: t.id, name: t.name, playing: t.playing })) })),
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
      regions: s.regions.filter((r) => r.behaviors.size > 0).map((r) => {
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

  macros: () => ({
    macros: game.macros.contents.sort((a, b) => a.name.localeCompare(b.name)).slice(0, 300).map((m) => ({ id: m.id, name: m.name, img: absUrl(m.img) })),
  }),
};
