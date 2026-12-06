// Pure builders for whole pages of keys, from Foundry state. No store import, so node tests can use them.
// Page from this scene, Copy Foundry hotbar, and (with the setup wizard) suggested pages.
import { uid } from "./listops.js";
import { plural } from "./plural.js";

/** Live keys for the scene being viewed: lights, darkness, playlists, combatants. */
export function sceneButtons(s, newId = uid) {
  const buttons = [];
  const add = (b) => buttons.push({ id: newId(), ...b });
  add({ label: "Lights on", icon: "lucide:lightbulb", color: "amber", action: "light.all", params: { on: true } });
  add({ label: "Snuff all", icon: "lucide:lightbulb-off", color: "slate", action: "light.all", params: { on: false } });
  for (const v of [0, 0.5, 1]) add({ label: `Darkness ${v * 100}%`, icon: v === 0 ? "lucide:sun" : v === 1 ? "lucide:moon" : "lucide:dusk", color: "indigo", action: "scene.darkness", params: { value: v, animate: true } });
  for (const g of s.lightGroups ?? []) add({ label: g.name, icon: g.kind === "area" ? "lucide:castle" : "lucide:flame", color: "amber", action: "light.group", params: { group: g.name, kind: g.kind, on: "toggle" } });
  for (const p of (s.playlists ?? []).filter((x) => x.sounds?.length).slice(0, 8)) add({ label: p.name, icon: "lucide:music", color: "emerald", action: "audio.playlist", params: { playlistId: p.id, name: p.name, play: "toggle" } });
  add({ label: "Stop audio", icon: "lucide:stop", color: "red", action: "audio.stopAll", params: {} });
  for (const c of (s.combat?.combatants ?? []).filter((x) => x.tokenId).slice(0, 12)) add({ label: c.name, icon: "", color: c.isNPC ? "red" : "sky", action: "token.control", params: { tokenId: c.tokenId, name: c.name, pan: true } });
  return buttons;
}

/** One macro key per filled slot of the GM's Foundry hotbar, in slot order. */
export function hotbarButtons(hotbar = [], newId = uid) {
  return hotbar.map((m) => ({ id: newId(), label: m.name.slice(0, 40), icon: m.img || "lucide:zap", color: "slate", action: "macro.execute", params: { id: m.id, name: m.name } }));
}

/** A key that applies a mood. */
export function moodButton(mood, newId = uid) {
  return { id: newId(), label: String(mood.name ?? "Mood").slice(0, 40), icon: mood.icon || "lucide:sparkles", color: mood.color || "slate", action: "mood.apply", params: { moodId: mood.id } };
}

// ---- Setup wizard: suggested pages -------------------------------------------------------------
// suggestPages(inspect, state, doc) looks at what the world has (the module's setup.inspect, or
// inspectFromState when the module is older) and proposes whole pages. Each page carries
// source:{kind:"suggested", id}, so running the wizard again knows which ones you already have.

const cut = (s, n = 40) => String(s ?? "").slice(0, n);

/** Skill labels a GM most often calls for, any system (matched on the label, so PF2e and dnd5e both work). */
const GOOD_SKILLS = ["perception", "insight", "stealth", "investigation", "survival", "arcana", "athletics", "deception", "religion", "nature", "medicine", "thievery", "occultism", "society"];
const SKILL_ICONS = { perception: "eye", insight: "brain", stealth: "footprints", investigation: "search", survival: "compass", arcana: "wand", athletics: "hand", deception: "message", religion: "book", nature: "leaf", medicine: "heart-pulse", thievery: "key", occultism: "ghost", society: "users" };

/**
 * The suggestion list, in the order the wizard shows it. Each entry is (ctx) => null (nothing to suggest)
 * or { id, name, reason, columns, buttons, scenes?, sceneNames? }. ctx = { inspect, state, doc, newId }.
 * Later features add entries with addSuggester (e.g. a "Table tools" page).
 */
export const SUGGESTERS = [
  function combat({ inspect, newId }) {
    const c = inspect.combat;
    const add = (label, icon, color, action, params = {}) => ({ id: newId(), label, icon: `lucide:${icon}`, color, action, params });
    return {
      id: "combat", name: "Combat", columns: 4,
      reason: c?.active ? `A fight is set up in Foundry right now (${plural(c.combatants, "combatant")}).` : "Start a fight, roll initiative, move the turn and end it. Works in any system.",
      buttons: [
        add("Add to combat", "user-plus", "slate", "combat.add"),
        add("Start combat", "swords", "red", "combat.start"),
        add("Roll NPC init", "dices", "red", "combat.rollNPC"),
        add("Roll everyone", "dices", "slate", "combat.rollAll"),
        add("Previous turn", "skip-back", "indigo", "combat.prev"),
        add("Next turn", "skip-forward", "indigo", "combat.next"),
        add("Clear targets", "crosshair", "slate", "token.untargetAll"),
        add("End combat", "flag", "slate", "combat.end"),
      ],
    };
  },

  function music({ state, newId }) {
    const lists = (state.playlists ?? []).filter((p) => p.sounds?.length);
    if (!lists.length) return null;
    const shown = lists.slice(0, 15);
    return {
      id: "music", name: "Music", columns: 4,
      reason: `${plural(lists.length, "playlist")} with tracks${lists.length > shown.length ? `; the first ${shown.length} get a key` : ""}, plus Stop audio.`,
      buttons: [
        ...shown.map((p) => ({ id: newId(), label: cut(p.name), icon: "lucide:music", color: "emerald", action: "audio.playlist", params: { playlistId: p.id, name: p.name, play: "toggle" } })),
        { id: newId(), label: "Stop audio", icon: "lucide:stop", color: "red", action: "audio.stopAll", params: {} },
      ],
    };
  },

  function macros({ state, newId }) {
    const hotbar = state.hotbar ?? [];
    if (hotbar.length) {
      return { id: "macros", name: "Macros", columns: 5, reason: `${plural(hotbar.length, "macro")} on your Foundry hotbar, in slot order.`, buttons: hotbarButtons(hotbar.slice(0, 30), newId) };
    }
    const all = state.macros ?? [];
    if (!all.length) return null;
    const shown = all.slice(0, 15);
    return {
      id: "macros", name: "Macros", columns: 5,
      reason: `Your Foundry hotbar is empty, so this takes ${all.length > shown.length ? `the first ${shown.length} of your ${all.length}` : `your ${plural(all.length, "macro")}`} by name.`,
      buttons: shown.map((m) => ({ id: newId(), label: cut(m.name), icon: m.img || "lucide:zap", color: "slate", action: "macro.execute", params: { id: m.id, name: m.name } })),
    };
  },

  function thisScene({ inspect, state, newId }) {
    const s = state.scene;
    if (!s) return null;
    const info = (inspect.scenes ?? []).find((x) => x.id === s.id);
    const name = info?.name ?? s.name;
    const navNote = info?.navName && info.navName !== name ? ` (navigation: ${info.navName})` : "";
    const bits = info ? [info.lights && plural(info.lights, "light"), info.doors && plural(info.doors, "door")].filter(Boolean).join(" and ") : "";
    return {
      id: `scene:${s.id}`, name: cut(name, 24), columns: 6, scenes: [s.id], sceneNames: [s.name],
      reason: `Lights, darkness and music for ${name}${navNote}${bits ? ` (${bits})` : ""}. Linked: the deck opens it when you view that scene.`,
      buttons: sceneButtons(state, newId),
    };
  },

  function partyChecks({ inspect, newId }) {
    const ch = inspect.checks;
    if (!inspect.counts?.party || !ch) return null;
    const skills = ch.skills ?? [];
    const good = GOOD_SKILLS.map((g) => skills.find((s) => String(s.label).toLowerCase() === g)).filter(Boolean);
    const picked = (good.length ? good : skills).slice(0, 8);
    const perception = (ch.other ?? []).filter((x) => x.kind === "perception" && !picked.some((s) => String(s.label).toLowerCase() === "perception"));
    const saves = (ch.saves ?? []).slice(0, 6);
    const key = (label, icon, kind, k, color) => ({ id: newId(), label: cut(label), icon: `lucide:${icon}`, color, action: "party.roll", params: { kind, key: k, rollMode: "blind" } });
    const buttons = [
      ...perception.map((x) => key(x.label, "eye", "perception", x.key, "sky")),
      ...picked.map((s) => key(s.label, SKILL_ICONS[String(s.label).toLowerCase()] ?? "dices", "skill", s.key, "sky")),
      ...saves.map((s) => key(`${s.label} save`, "shield", "save", s.key, "violet")),
    ];
    if (!buttons.length) return null;
    return {
      id: "party", name: "Party checks", columns: 5,
      reason: `Secret rolls for ${inspect.counts.party === 1 ? "your player character" : `all ${inspect.counts.party} player characters`}: you see the totals, they don't.`,
      buttons,
    };
  },

  function tableTools({ state, newId }) {
    const add = (label, icon, color, action, params = {}) => ({ id: newId(), label, icon: `lucide:${icon}`, color, action, params });
    const rest = state.gm?.canRest;
    return {
      id: "tabletools", name: "Table", columns: 4,
      reason: `Move time on${rest ? ", short and long rests for the party" : ""}, reveal an ambush and start the fight, bring players to your scene, and ping a token for everyone.`,
      buttons: [
        add("+10 min", "hourglass", "slate", "time.advance", { seconds: 600 }),
        add("+1 hour", "timer", "slate", "time.advance", { seconds: 3600 }),
        ...(rest ? [add("Short rest", "tent", "emerald", "party.rest", { kind: "short", advance: true }), add("Long rest", "bed", "emerald", "party.rest", { kind: "long", advance: true })] : []),
        add("Reveal & fight", "eye", "red", "encounter.reveal", { addToCombat: true, rollNpc: true, start: true }),
        add("Bring players here", "map-pin", "indigo", "view.pull"),
        add("Look here", "megaphone", "indigo", "view.ping", { pull: true }),
      ],
    };
  },

  function weather({ inspect, newId }) {
    const presets = inspect.weather?.presets ?? [];
    if (!presets.length) return null;
    const shown = presets.slice(0, 14);
    return {
      id: "weather", name: "Weather", columns: 5, reason: `FXMaster is active: ${plural(presets.length, "weather preset")}, each on or off, plus Clear weather.`,
      buttons: [
        ...shown.map((p) => ({ id: newId(), label: cut(p.label ?? p.name), icon: "lucide:rain", color: "sky", action: "weather.toggle", params: { name: p.name } })),
        { id: newId(), label: "Clear weather", icon: "lucide:sun", color: "slate", action: "weather.stop", params: {} },
      ],
    };
  },

  function effects({ inspect, newId }) {
    const list = inspect.effects ?? [];
    if (!list.length) return null;
    return {
      id: "effects", name: "Effects", columns: 5, reason: `Sequencer is active: ${plural(list.length, "effect")} from your installed packs, played on the selected token.`,
      buttons: [
        ...list.map((e) => ({ id: newId(), label: cut(e.label), icon: "lucide:sparkles", color: "violet", action: "fx.play", params: { file: e.path, at: "selected", scale: 1 } })),
        { id: newId(), label: "Stop effects", icon: "lucide:stop", color: "slate", action: "fx.stop", params: {} },
      ],
    };
  },

  function tables({ state, newId }) {
    const list = state.gm?.tables ?? [];
    if (!list.length) return null;
    const shown = list.slice(0, 15);
    return {
      id: "tables", name: "Tables", columns: 5,
      reason: `${plural(list.length, "roll table")}${list.length > shown.length ? `; the first ${shown.length} get a key` : ""}. Results go to you only.`,
      buttons: shown.map((t) => ({ id: newId(), label: cut(t.name), icon: t.img || "lucide:scroll", color: "slate", action: "table.roll", params: { tableId: t.id, rollMode: "gm" } })),
    };
  },

  // ---- optional modules ------------------------------------------------------------------------------
  /** JB2A: one page of spell effects, grouped (healing and buffs, attacks, big moments). */
  function spellEffects({ inspect, newId }) {
    const groups = inspect.jb2a ?? [];
    const n = groups.reduce((k, g) => k + g.effects.length, 0);
    if (!n) return null;
    const color = { "Healing and buffs": "emerald", Attacks: "red", "Area and big moments": "amber" };
    return {
      id: "spell-effects", name: "Spell effects", columns: 6,
      reason: `JB2A is installed: ${plural(n, "spell effect")} in ${groups.map((g) => g.group.toLowerCase()).join(", ")}. Each plays on the selected token (or at your targets: edit the key).`,
      buttons: [
        ...groups.flatMap((g) => g.effects.map((e) => ({ id: newId(), label: cut(e.label), icon: "lucide:sparkles", color: color[g.group] ?? "violet", action: "fx.play", params: { file: e.path, at: "selected", scale: 1 } }))),
        { id: newId(), label: "Stop effects", icon: "lucide:stop", color: "slate", action: "fx.stop", params: {} },
      ],
    };
  },

  /** Item Piles / TokenBar: turn the fallen into loot, give XP, take a break. */
  function lootAndRewards({ inspect, newId }) {
    const c = inspect.capabilities ?? {};
    if (!c.itempiles && !c.tokenbar && !c.breaktime) return null;
    const b = [];
    const add = (label, icon, color, action, params = {}) => b.push({ id: newId(), label, icon: `lucide:${icon}`, color, action, params });
    if (c.itempiles) add("Make loot pile", "package", "amber", "pile.create");
    if (c.tokenbar) { add("Make lootable", "coins", "amber", "tokenbar.lootable"); for (const xp of [50, 100, 250, 500]) add(`${xp} XP`, "star", "emerald", "tokenbar.xp", { xp }); }
    if (c.breaktime) { add("Call a break", "beer", "slate", "break.start"); add("End the break", "play", "slate", "break.end"); }
    const names = [c.itempiles && "Item Piles", c.tokenbar && "Monk's TokenBar", c.breaktime && "Monk's Break Time"].filter(Boolean);
    return { id: "loot", name: "Loot and rewards", columns: 4, reason: `${names.join(", ")}: loot piles from the selected token${c.tokenbar ? ", XP awards split by TokenBar" : ""}${c.breaktime ? ", and a break button" : ""}. Fill a pile from the Token tab.`, buttons: b };
  },

  /** Token Magic FX: a few looks to toggle on the selected token. */
  function tokenFx({ inspect, newId }) {
    const all = inspect.tmfxPresets ?? [];
    if (!inspect.capabilities?.tokenmagic || !all.length) return null;
    const wanted = ["glow", "bloodSplat", "fire", "electric", "frozen", "invisibility", "shadow", "smoky area", "pure fire aura", "spectral body", "dream", "mantle of madness"];
    const shown = [...wanted.filter((w) => all.includes(w)), ...all.filter((p) => !wanted.includes(p))].slice(0, 11);
    return {
      id: "token-fx", name: "Token FX", columns: 4, reason: `Token Magic FX is active: ${plural(shown.length, "look")} to switch on or off on the selected token, plus Clear.`,
      buttons: [
        ...shown.map((p) => ({ id: newId(), label: cut(p.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/^./, (x) => x.toUpperCase())), icon: "lucide:wand", color: "violet", action: "tmfx.apply", params: { preset: p, target: "selected", on: "toggle" } })),
        { id: newId(), label: "Clear token FX", icon: "lucide:undo", color: "slate", action: "tmfx.clear", params: { target: "selected" } },
      ],
    };
  },

  /** Monk's Common Display, Scene Transitions, Syrinscape: what the table TV shows, title cards, ambience. */
  function tableExtras({ inspect, newId }) {
    const c = inspect.capabilities ?? {};
    const b = [];
    const add = (label, icon, color, action, params = {}) => b.push({ id: newId(), label, icon: `lucide:${icon}`, color, action, params });
    if (c.commonDisplay) { add("TV: combat", "image", "indigo", "display.set", { screen: "combat", screenOn: true }); add("TV: whole scene", "image", "indigo", "display.set", { screen: "scene", screenOn: true }); add("TV: my view", "image", "indigo", "display.set", { screen: "gm", screenOn: true }); }
    if (c.transitions) for (const sc of (inspect.scenes ?? []).filter((x) => !x.viewed).slice(0, 4)) add(`Title: ${cut(sc.name, 24)}`, "film", "sky", "scene.transition", { sceneId: sc.id, text: sc.name, seconds: 4 });
    if (c.syrinscape) add("Stop Syrinscape", "mute", "red", "syrinscape.stopAll");
    if (!b.length) return null;
    const names = [c.commonDisplay && "Monk's Common Display (what the table TV shows)", c.transitions && "Scene Transitions (title cards for your scenes)", c.syrinscape && "Syrinscape (add moods from Scene > Audio)"].filter(Boolean);
    return { id: "table-extras", name: "Table extras", columns: 4, reason: names.join("; ") + ".", buttons: b };
  },

  function moods({ doc, newId }) {
    const list = doc?.moods ?? [];
    if (!list.length) return null;
    return { id: "moods", name: "Moods", columns: 4, reason: `${plural(list.length, "mood")} you saved on the Scene tab, one key each.`, buttons: list.slice(0, 24).map((m) => moodButton(m, newId)) };
  },
];

/** Add a suggestion builder (after the one with `after` as its function name, else at the end). */
export function addSuggester(fn, { after } = {}) {
  if (SUGGESTERS.includes(fn)) return;
  const i = after ? SUGGESTERS.findIndex((f) => f.name === after) : -1;
  if (i >= 0) SUGGESTERS.splice(i + 1, 0, fn); else SUGGESTERS.push(fn);
}

/** Does the layout already have this suggested page? (A scene suggestion also counts a page linked to that scene.) */
function existingFor(doc, sug) {
  return (doc?.pages ?? []).find((p) => (p.source?.kind === "suggested" && p.source.id === sug.id)
    || (sug.scenes?.length && p.scenes?.some((id) => sug.scenes.includes(id)))) ?? null;
}

/**
 * Suggested pages for this world. Returns [{ id, name, reason, checked, have, page }], where `page` is
 * ready to push into the layout. Pages you already have are listed unchecked with that as the reason.
 */
export function suggestPages(inspect, state, doc, newId = uid) {
  const ctx = { inspect: inspect ?? {}, state: state ?? {}, doc: doc ?? { pages: [] }, newId };
  const out = [];
  for (const fn of SUGGESTERS) {
    let sug = null;
    try { sug = fn(ctx); } catch (e) { console.warn("Touch Deck | suggestion failed", fn.name, e); }
    if (!sug || !sug.buttons?.length) continue;
    const have = existingFor(ctx.doc, sug);
    const page = {
      id: have?.id ?? newId(), name: sug.name, columns: sug.columns ?? 5, buttons: sug.buttons, source: { kind: "suggested", id: sug.id },
      ...(sug.scenes?.length ? { scenes: sug.scenes, sceneNames: sug.sceneNames ?? [] } : {}),
    };
    out.push({ id: sug.id, name: sug.name, reason: have ? `You already have this page (“${have.name}”).` : sug.reason, checked: !have, have: !!have, page });
  }
  return out;
}

/** Macro pages are opt-in in the wizard, where the GM can review the proposed selection. */
export function setupWizardSuggestions(inspect, state, doc, newId) {
  return suggestPages(inspect, state, doc, newId).map((item) => item.id === "macros" ? { ...item, checked: false } : item);
}

/** A setup.inspect-shaped summary from the deck's own state, for modules too old to answer setup.inspect. */
export function inspectFromState(s = {}) {
  return {
    system: s.system ?? null, capabilities: s.capabilities ?? {}, combat: { active: !!s.combat, started: !!s.combat?.started, combatants: s.combat?.combatants?.length ?? 0 },
    counts: {
      playlists: s.playlists?.length ?? 0, playlistsWithTracks: (s.playlists ?? []).filter((p) => p.sounds?.length).length,
      macros: s.macros?.length ?? 0, hotbar: s.hotbar?.length ?? 0, tables: s.gm?.tables?.length ?? 0, party: s.party?.length ?? 0, journals: 0,
    },
    scenes: (s.scenes ?? []).map((x) => ({ id: x.id, name: x.name, active: x.active, viewed: x.viewed })),
    checks: null, weather: null, effects: null,
  };
}

/** Put the chosen pages in the layout (inside one mutate, so one Undo takes them all back) and mark setup done. */
export function addSuggestedPages(d, pages, at = Date.now()) {
  for (const page of pages) {
    const i = d.pages.findIndex((p) => p.id === page.id || (page.source?.kind === "suggested"
      && p.source?.kind === "suggested" && p.source.id === page.source.id));
    const previous = d.pages[i];
    const next = { ...previous, ...page, id: previous?.id ?? page.id, name: cut(String(page.name ?? "").trim() || "Page") };
    if (previous) d.pages[i] = next;
    else d.pages.push(next);
  }
  d.setup = { ...(d.setup ?? {}), done: true, at };
  return d;
}

/** The starter layout nobody has touched yet, or nothing but empty pages: the deck offers the wizard. */
export function isStarterLayout(doc) {
  if (!doc || doc.setup?.done) return false;
  const pages = doc.pages ?? [];
  if (!pages.some((p) => p.buttons?.length) && !doc.hotbar?.length) return true;
  return doc.rev === 1 && pages.length === 1 && pages[0].id === "main"
    && pages[0].buttons?.length === 7 && pages[0].buttons.every((b) => b.id?.startsWith("b-"));
}
