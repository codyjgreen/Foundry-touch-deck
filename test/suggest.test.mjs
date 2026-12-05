// Setup wizard: which pages get suggested, with what keys, and how they land in the layout. Pure web helpers.
import { test } from "node:test";
import assert from "node:assert/strict";
import { suggestPages, inspectFromState, addSuggestedPages, isStarterLayout, addSuggester, SUGGESTERS } from "../web/src/lib/pageBuilders.js";
import { DEFAULT_DECKS } from "../relay/src/decks.js";
import { validDecks } from "../relay/src/decks.js";

let n = 0;
const newId = () => `id${++n}`;

const inspect = (over = {}) => ({
  system: { id: "dnd5e", version: "6.1.2", title: "D&D Fifth Edition" },
  capabilities: { fxmaster: false, sequencer: false },
  combat: { active: false, started: false, combatants: 0 },
  counts: { playlists: 2, playlistsWithTracks: 1, macros: 1, hotbar: 1, tables: 1, party: 2, journals: 3 },
  scenes: [{ id: "cave", name: "Goblin Cave", active: true, viewed: true, doors: 2, lights: 4, notes: 1, sounds: 1, tiles: 0 }],
  checks: {
    skills: [{ kind: "skill", key: "acr", label: "Acrobatics" }, { kind: "skill", key: "prc", label: "Perception" }, { kind: "skill", key: "ins", label: "Insight" }, { kind: "skill", key: "ste", label: "Stealth" }],
    saves: [{ kind: "save", key: "dex", label: "Dexterity" }, { kind: "save", key: "wis", label: "Wisdom" }],
    other: [],
  },
  weather: null, effects: null,
  ...over,
});
const state = () => ({
  scene: { id: "cave", name: "Goblin Cave", darkness: 0.2 },
  lightGroups: [],
  playlists: [{ id: "pl1", name: "Battle", sounds: [{ id: "a" }] }, { id: "pl2", name: "Empty", sounds: [] }],
  hotbar: [{ slot: 1, id: "m1", name: "Boom", img: "icons/boom.svg" }],
  macros: [{ id: "m1", name: "Boom" }, { id: "m2", name: "Fizz" }],
  gm: { tables: [{ id: "rt1", name: "Wild Magic", img: null }] },
  combat: null,
});
const doc = () => structuredClone(DEFAULT_DECKS);
const ids = (list) => list.map((x) => x.id);

test("a plain dnd5e world: combat, music, macros, this scene, party checks, table tools, tables (no weather/effects/moods)", () => {
  const s = suggestPages(inspect(), state(), doc(), newId);
  assert.deepEqual(ids(s), ["combat", "music", "macros", "scene:cave", "party", "tabletools", "tables"]);
  assert.ok(s.every((x) => x.checked && !x.have && x.reason));
  for (const x of s) assert.deepEqual(x.page.source, { kind: "suggested", id: x.id });
});

test("music: playlists with tracks plus Stop audio; macros from the hotbar", () => {
  const s = suggestPages(inspect(), state(), doc(), newId);
  const music = s.find((x) => x.id === "music").page.buttons;
  assert.deepEqual(music.map((b) => b.action), ["audio.playlist", "audio.stopAll"], "the empty playlist gets no key");
  assert.equal(music[0].params.playlistId, "pl1");
  const macros = s.find((x) => x.id === "macros");
  assert.deepEqual(macros.page.buttons.map((b) => b.params.id), ["m1"]);
  assert.match(macros.reason, /hotbar/);
});

test("macros fall back to the first 15 by name when the Foundry hotbar is empty", () => {
  const st = { ...state(), hotbar: [], macros: Array.from({ length: 20 }, (_, i) => ({ id: `m${i}`, name: `Macro ${i}` })) };
  const m = suggestPages(inspect(), st, doc(), newId).find((x) => x.id === "macros");
  assert.equal(m.page.buttons.length, 15);
  assert.match(m.reason, /first 15 of your 20/);
});

test("this scene: linked to the viewed scene and counts its lights and doors", () => {
  const sc = suggestPages(inspect(), state(), doc(), newId).find((x) => x.id === "scene:cave");
  assert.deepEqual(sc.page.scenes, ["cave"]);
  assert.deepEqual(sc.page.sceneNames, ["Goblin Cave"]);
  assert.match(sc.reason, /4 lights and 2 doors/);
  assert.equal(sc.page.buttons[0].action, "light.all");
});

test("party checks are system-neutral: picked by label, blind, with saves after", () => {
  const p = suggestPages(inspect(), state(), doc(), newId).find((x) => x.id === "party").page.buttons;
  assert.deepEqual(p.map((b) => b.label), ["Perception", "Insight", "Stealth", "Dexterity save", "Wisdom save"], "Acrobatics is not a usual call");
  assert.deepEqual(p[0].params, { kind: "skill", key: "prc", rollMode: "blind" });
  assert.deepEqual(p[3].params, { kind: "save", key: "dex", rollMode: "blind" });
  // PF2e-style: perception is its own kind, skills by slug; unknown labels fall back to the first skills.
  const pf = inspect({ checks: { skills: [{ key: "crafting", label: "Crafting" }, { key: "stealth", label: "Stealth" }], saves: [{ key: "will", label: "Will" }], other: [{ kind: "perception", key: "perception", label: "Perception" }] } });
  const q = suggestPages(pf, state(), doc(), newId).find((x) => x.id === "party").page.buttons;
  assert.deepEqual(q.map((b) => [b.label, b.params.kind, b.params.key]), [["Perception", "perception", "perception"], ["Stealth", "skill", "stealth"], ["Will save", "save", "will"]]);
  // No party, or no check names: no page.
  assert.ok(!suggestPages(inspect({ counts: { ...inspect().counts, party: 0 } }), state(), doc(), newId).some((x) => x.id === "party"));
  assert.ok(!suggestPages(inspect({ checks: null }), state(), doc(), newId).some((x) => x.id === "party"));
});

test("weather only with FXMaster presets, effects only with Sequencer effects, moods only when saved", () => {
  const full = inspect({ weather: { presets: [{ name: "rain", label: "Rain" }, { name: "fog", label: "Fog" }] }, effects: [{ label: "Explosion", path: "jb2a.explosion.01.orange" }] });
  const d = { ...doc(), moods: [{ id: "md1", name: "Night", icon: "lucide:moon", color: "indigo" }] };
  const s = suggestPages(full, state(), d, newId);
  assert.deepEqual(ids(s).slice(-4), ["weather", "effects", "tables", "moods"]);
  assert.ok(ids(s).includes("tabletools"));
  const w = s.find((x) => x.id === "weather").page.buttons;
  assert.deepEqual(w.map((b) => b.action), ["weather.toggle", "weather.toggle", "weather.stop"]);
  assert.deepEqual(w[0].params, { name: "rain" });
  const fx = s.find((x) => x.id === "effects").page.buttons;
  assert.deepEqual(fx[0].params, { file: "jb2a.explosion.01.orange", at: "selected", scale: 1 });
  assert.deepEqual(s.find((x) => x.id === "moods").page.buttons[0].params, { moodId: "md1" });
});

test("pages you already have are listed unchecked with the reason", () => {
  const d = doc();
  d.pages.push({ id: "x", name: "My music", buttons: [], source: { kind: "suggested", id: "music" } });
  d.pages.push({ id: "y", name: "Cave", buttons: [], scenes: ["cave"] });
  const s = suggestPages(inspect(), state(), d, newId);
  const music = s.find((x) => x.id === "music");
  assert.equal(music.checked, false);
  assert.equal(music.have, true);
  assert.match(music.reason, /You already have this page \(“My music”\)/);
  assert.equal(s.find((x) => x.id === "scene:cave").checked, false, "a page linked to the scene counts");
  assert.equal(s.find((x) => x.id === "combat").checked, true);
});

test("addSuggestedPages: pages appended in one change, names trimmed, setup marked done; the result is a valid layout", () => {
  const d = doc();
  const s = suggestPages(inspect(), state(), d, newId).slice(0, 3);
  addSuggestedPages(d, s.map((x, i) => ({ ...x.page, name: i === 0 ? "  Fight  " : i === 1 ? "   " : x.name })), 123);
  assert.deepEqual(d.pages.map((p) => p.name), ["Main", "Fight", "Page", "Macros"]);
  assert.deepEqual(d.setup, { done: true, at: 123 });
  assert.equal(validDecks(d), true);
});

test("isStarterLayout: the untouched default or only empty pages", () => {
  assert.equal(isStarterLayout(doc()), true);
  assert.equal(isStarterLayout({ pages: [{ id: "a", buttons: [] }] }), true);
  const edited = doc();
  edited.pages[0].buttons.push({ id: "k1", label: "Mine" });
  assert.equal(isStarterLayout(edited), false);
  const more = doc();
  more.pages.push({ id: "p2", buttons: [{ id: "k" }] });
  assert.equal(isStarterLayout(more), false);
});

test("inspectFromState gives the wizard enough to work with an older module", () => {
  const i = inspectFromState({ ...state(), party: [{ id: "pc1" }], scenes: [{ id: "cave", name: "Goblin Cave", active: true, viewed: true }] });
  assert.equal(i.counts.playlistsWithTracks, 1);
  assert.equal(i.counts.party, 1);
  assert.deepEqual(ids(suggestPages(i, state(), doc(), newId)), ["combat", "music", "macros", "scene:cave", "tabletools", "tables"]);
});

test("addSuggester: later features slot a page in after a named one", () => {
  const before = SUGGESTERS.length;
  function extraTools({ newId: id }) { return { id: "extratools", name: "Extra tools", reason: "Time and rest.", buttons: [{ id: id(), label: "+1 h", action: "time.advance", params: { seconds: 3600 } }] }; }
  addSuggester(extraTools, { after: "partyChecks" });
  addSuggester(extraTools, { after: "partyChecks" }); // once only
  try {
    assert.equal(SUGGESTERS.length, before + 1);
    const s = ids(suggestPages(inspect(), state(), doc(), newId));
    assert.equal(s[s.indexOf("party") + 1], "extratools");
  } finally { SUGGESTERS.splice(SUGGESTERS.indexOf(extraTools), 1); }
});

test("table tools: rest keys only when the system can rest", () => {
  const withRest = suggestPages(inspect(), { ...state(), gm: { ...state().gm, canRest: true } }, doc(), newId).find((x) => x.id === "tabletools").page.buttons;
  assert.deepEqual(withRest.map((b) => b.action), ["time.advance", "time.advance", "party.rest", "party.rest", "encounter.reveal", "view.pull", "view.ping"]);
  const noRest = suggestPages(inspect(), state(), doc(), newId).find((x) => x.id === "tabletools").page.buttons;
  assert.ok(!noRest.some((b) => b.action === "party.rest"));
});

test("module suggestions: spell effects (JB2A groups), loot and rewards, token FX, table extras: only when their module is active", async () => {
  const { suggestPages } = await import("../web/src/lib/pageBuilders.js");
  let n = 0;
  const id = () => `k${++n}`;
  const none = suggestPages({ capabilities: {} }, {}, { pages: [] }, id).map((x) => x.id);
  for (const k of ["spell-effects", "loot", "token-fx", "table-extras"]) assert.ok(!none.includes(k), k);
  const inspect = {
    capabilities: { itempiles: true, tokenbar: true, breaktime: true, tokenmagic: true, commonDisplay: true, transitions: true, syrinscape: true },
    jb2a: [{ group: "Attacks", effects: [{ label: "Fire bolt", path: "jb2a.fire_bolt.orange" }] }],
    tmfxPresets: ["glow", "fire", "zzz"],
    scenes: [{ id: "s1", name: "Cave", viewed: true }, { id: "s2", name: "Town", viewed: false }],
  };
  const out = Object.fromEntries(suggestPages(inspect, {}, { pages: [] }, id).map((x) => [x.id, x.page.buttons]));
  assert.deepEqual(out["spell-effects"].map((b) => [b.label, b.action]), [["Fire bolt", "fx.play"], ["Stop effects", "fx.stop"]]);
  assert.deepEqual(out.loot.map((b) => b.action), ["pile.create", "tokenbar.lootable", "tokenbar.xp", "tokenbar.xp", "tokenbar.xp", "tokenbar.xp", "break.start", "break.end"]);
  assert.deepEqual(out["token-fx"].map((b) => b.label), ["Glow", "Fire", "Zzz", "Clear token FX"]);
  assert.deepEqual(out["table-extras"].map((b) => b.label), ["TV: combat", "TV: whole scene", "TV: my view", "Title: Town", "Stop Syrinscape"]);
  const { ICONS } = await import("../web/src/lib/icons.js").catch(() => ({ ICONS: null }));
  if (ICONS) for (const bs of Object.values(out)) for (const b of bs) assert.ok(ICONS[b.icon.replace("lucide:", "")], b.icon);
});

test("effect names read like names: sizes dropped, first word capitalised", async () => {
  const { pretty } = await import("../web/src/lib/fxNames.js");
  assert.equal(pretty("jb2a.healing_generic.200px.red"), "Healing generic · red");
  assert.equal(pretty("jb2a.fireball.explosion.orange"), "Fireball · explosion · orange");
  assert.equal(pretty("odd"), "odd");
});
