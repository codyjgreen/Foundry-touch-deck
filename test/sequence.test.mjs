// Moods compile to one sequence.run; keys merge the band's roll settings. Pure web helpers.
import { test } from "node:test";
import assert from "node:assert/strict";
import { moodSteps, moodSequence, moodMatch, captureMood, moodSummary, emptyMood, MOOD_FX_NAME } from "../web/src/lib/mood.js";
import { prepParams, usesRollPrefs, sequenceToast, partyRollResults, stepSummary } from "../web/src/lib/sequence.js";
import { applyHint, pickerOptions, captureParams } from "../web/src/lib/pickers.js";
import { sceneButtons, hotbarButtons, moodButton } from "../web/src/lib/pageBuilders.js";

const state = () => ({
  scene: { id: "cave", name: "Goblin Cave", darkness: 0.8 },
  lights: [{ id: "l1", on: true }, { id: "l2", on: false }, { id: "l3", on: true }],
  lightGroups: [{ name: "Torchlight", kind: "tag", on: true, count: 2 }],
  sounds: [{ id: "s1", on: true }, { id: "s2", on: false }],
  playlists: [
    { id: "pl1", name: "Battle", playing: false, sounds: [{ id: "a", name: "Drums", playing: false }] },
    { id: "pl2", name: "Tavern", playing: true, sounds: [{ id: "f", name: "Fiddle", playing: true }, { id: "c", name: "Chatter", playing: false }] },
  ],
});

const full = {
  ...emptyMood(), id: "m1", name: "Night", sceneId: "cave", sceneName: "Goblin Cave", switchScene: true,
  darkness: 0.8, lightsOn: ["l1", "l3"], lightGroups: [{ group: "Torchlight", kind: "tag", on: true }], ambientOn: ["s1"],
  audio: { tracks: [{ playlistId: "pl2", soundId: "f", name: "Fiddle" }], playlists: [], stopOthers: true },
  weather: { presets: ["fog"] }, fx: { file: "jb2a.fog", at: "center", scale: 2, persist: true }, journal: { uuid: "JournalEntry.j1", name: "Night falls" },
};

test("moodSteps: the documented order, scene first when it switches", () => {
  const steps = moodSteps(full, { sceneId: "tavern" });
  assert.deepEqual(steps.map((s) => s.action), [
    "scene.view", "scene.darkness", "light.set", "light.group", "audio.ambientSet", "audio.only", "weather.set", "fx.stop", "fx.play", "journal.show",
  ]);
  assert.deepEqual(steps[0].params, { sceneId: "cave" });
  assert.deepEqual(steps[2].params, { on: ["l1", "l3"], exact: true });
  assert.deepEqual(steps[3].params, { group: "Torchlight", kind: "tag", on: true });
  assert.deepEqual(steps[5].params, { tracks: [{ playlistId: "pl2", soundId: "f", name: "Fiddle" }], playlists: [], stopOthers: true });
  assert.deepEqual(steps[7].params, { name: MOOD_FX_NAME });
  assert.deepEqual(steps[8].params, { file: "jb2a.fog", at: "center", scale: 2, persist: true, name: MOOD_FX_NAME });
  assert.deepEqual(steps[9].params, { uuid: "JournalEntry.j1", force: true });
  assert.equal(moodSteps(full, { sceneId: "cave" })[0].action, "scene.darkness", "already there: no scene.view");
});

test("moodSteps: null parts are left alone; scene-only ids are skipped on other scenes", () => {
  assert.deepEqual(moodSteps({ ...emptyMood(), darkness: 0 }, { sceneId: "x" }).map((s) => s.action), ["scene.darkness"]);
  const linked = { ...full, switchScene: false };
  const elsewhere = moodSteps(linked, { sceneId: "tavern" }).map((s) => s.action);
  assert.ok(!elsewhere.includes("scene.view"));
  assert.ok(!elsewhere.includes("light.set") && !elsewhere.includes("audio.ambientSet"), "light/ambient ids belong to the cave");
  assert.ok(elsewhere.includes("scene.darkness") && elsewhere.includes("audio.only"));
  assert.deepEqual(moodSteps({ ...emptyMood(), fx: { file: "" } }), [], "an effect without a file does nothing");
  assert.equal(moodSequence(full, {}).stopOnError, false, "a mood keeps going past a missing light group");
  assert.ok(moodSequence(full, {}).steps.length <= 20, "fits in one sequence");
});

test("moodMatch: Active, mixed, off, and what it ignores", () => {
  const s = state();
  assert.equal(moodMatch(full, s), true, "weather, effect and journal are not compared");
  assert.equal(moodMatch({ ...full, darkness: 0.81 }, s), true, "darkness within 0.02");
  assert.equal(moodMatch({ ...full, darkness: 0.5 }, s), "mixed");
  assert.equal(moodMatch({ ...emptyMood(), darkness: 0.1 }, s), false);
  assert.equal(moodMatch(emptyMood(), s), null, "nothing to compare");
  assert.equal(moodMatch({ ...full, sceneId: "elsewhere" }, s), false, "a switching mood isn't active on another scene");
  const linkedElsewhere = { ...full, sceneId: "elsewhere", switchScene: false, lightsOn: ["l2"] };
  assert.equal(moodMatch(linkedElsewhere, s), true, "lights only compared on the mood's own scene");
  const extra = state();
  extra.playlists[0].sounds[0].playing = true;
  assert.equal(moodMatch({ ...emptyMood(), audio: full.audio }, extra), false, "stopOthers: tracks must match exactly");
  assert.equal(moodMatch({ ...emptyMood(), audio: { ...full.audio, stopOthers: false } }, extra), true, "otherwise a superset is fine");
  const lights = state();
  lights.lights[1].on = true;
  assert.equal(moodMatch({ ...emptyMood(), lightsOn: ["l1", "l3"] }, lights), false, "an extra light on breaks an exact set");
  assert.equal(moodMatch({ ...emptyMood(), lightsOn: ["l1", "l3", "deleted"] }, state()), true, "lights that no longer exist are ignored");
});

test("captureMood records what is on now, and only what was ticked", () => {
  const m = captureMood(state(), { ambient: false, weather: true }, { weatherActive: ["rain"] });
  assert.equal(m.sceneId, "cave");
  assert.equal(m.darkness, 0.8);
  assert.deepEqual(m.lightsOn, ["l1", "l3"]);
  assert.equal(m.ambientOn, null);
  assert.deepEqual(m.audio.tracks, [{ playlistId: "pl2", soundId: "f", name: "Fiddle" }]);
  assert.deepEqual(m.weather, { presets: ["rain"] });
  assert.equal(captureMood(state(), { scene: false }).sceneId, null);
  assert.equal(captureMood(state(), {}).weather, null, "no weather list, no weather part");
  assert.match(moodSummary(full), /Darkness 80% · 2 lights on, the rest off/);
  assert.equal(moodSummary(emptyMood()), "Changes nothing yet");
});

test("prepParams: band settings for rolls; the key's own settings win", () => {
  const prefs = { mode: "adv", rollMode: "gm" };
  assert.deepEqual(prepParams("roll.formula", { formula: "1d20" }, prefs), { mode: "adv", rollMode: "gm", formula: "1d20" });
  assert.deepEqual(prepParams("roll.formula", { formula: "1d20", rollMode: "blind" }, prefs).rollMode, "blind");
  assert.deepEqual(prepParams("party.roll", { kind: "skill", key: "prc", rollMode: "blind" }, prefs), { kind: "skill", key: "prc", rollMode: "blind", mode: "adv" });
  assert.deepEqual(prepParams("party.roll", { kind: "skill", key: "prc" }, prefs).rollMode, "gm", "Header setting = the band");
  assert.deepEqual(prepParams("light.all", { on: true }, prefs), { on: true }, "non-roll actions untouched");
  const seq = { steps: [{ action: "scene.darkness", params: { value: 1 } }, { action: "roll.check", params: { kind: "skill", key: "ste" }, delayMs: 500 }], stopOnError: true };
  const out = prepParams("sequence.run", seq, prefs);
  assert.deepEqual(out.steps[1], { action: "roll.check", params: { mode: "adv", rollMode: "gm", kind: "skill", key: "ste" }, delayMs: 500 });
  assert.deepEqual(out.steps[0].params, { value: 1 });
  assert.equal(seq.steps[1].params.mode, undefined, "the saved key is not mutated");
  assert.equal(usesRollPrefs("sequence.run", seq), true);
  assert.equal(usesRollPrefs("sequence.run", { steps: [seq.steps[0]] }), false, "no roll step: don't consume the band's Adv.");
  assert.deepEqual(prepParams("roll.check", { key: "x" }, null), { key: "x" });
});

test("sequenceToast and party roll results", () => {
  assert.deepEqual(sequenceToast({ ok: true, completed: 4, total: 4, results: [] }), { text: "4 of 4 steps done", kind: "ok" });
  const stopped = { ok: false, completed: 2, total: 4, stopped: true, results: [{ ok: true }, { ok: true }, { ok: false, error: { message: "Door not found" } }] };
  assert.equal(sequenceToast(stopped, "Ambush").text, "Ambush: Stopped at step 3: Door not found");
  const kept = { ok: false, completed: 3, total: 4, stopped: false, results: [{ ok: true }, { ok: false, error: { message: "No lights" } }, { ok: true }, { ok: true }] };
  assert.equal(sequenceToast(kept).text, "3 of 4 steps done. Step 2 failed: No lights");
  assert.deepEqual(partyRollResults({ results: [{ action: "scene.darkness", ok: true }, { action: "party.roll", ok: true, data: { results: [{ name: "Sera", total: 18 }] } }] }), [{ name: "Sera", total: 18 }]);
  assert.equal(partyRollResults({ results: [] }), null);
  assert.equal(stepSummary({ action: "scene.darkness", params: { value: 0.5 } }), "Set darkness: 50%");
  assert.equal(stepSummary({ action: "macro.execute", params: { name: "Boom" } }), "Run a macro: Boom");
});

test("pickers, hints and page builders are pure and shared", () => {
  const s = { ...state(), macros: [{ id: "m1", name: "Boom", img: "icons/boom.svg" }] };
  const [opt] = pickerOptions("macro", { state: s, params: { name: "" } });
  assert.deepEqual(opt.params, { name: "Boom", id: "m1" });
  assert.deepEqual(applyHint({ label: "New key", icon: "lucide:sparkles", color: "slate" }, opt.hint), { label: "Boom", icon: "icons/boom.svg", color: "slate" });
  assert.deepEqual(applyHint({ label: "Mine", icon: "lucide:flame", color: "red" }, opt.hint), { label: "Mine", icon: "lucide:flame", color: "red" }, "the GM's own choices stay");
  const [moodOpt] = pickerOptions("mood", { moods: [full], params: {} });
  assert.deepEqual(moodOpt.params, { moodId: "m1" });
  assert.deepEqual(captureParams("lights", s, { exact: true }), { exact: true, on: ["l1", "l3"] });
  assert.deepEqual(captureParams("audio", s, { stopOthers: true }).tracks, [{ playlistId: "pl2", soundId: "f", name: "Fiddle" }]);
  let n = 0;
  const ids = () => `k${++n}`;
  const keys = sceneButtons(s, ids);
  assert.ok(keys.some((k) => k.action === "light.group" && k.params.group === "Torchlight"));
  assert.equal(keys[0].id, "k1");
  const next = `k${n + 1}`;
  assert.deepEqual(hotbarButtons([{ id: "m1", name: "Boom", img: "" }], ids)[0], { id: next, label: "Boom", icon: "lucide:zap", color: "slate", action: "macro.execute", params: { id: "m1", name: "Boom" } });
  assert.deepEqual(moodButton(full, () => "x").params, { moodId: "m1" });
});

test("capture: a scene with no lights or ambient sounds records nothing for them (left alone, not 'every light off')", async () => {
  const { captureMood, moodParts } = await import("../web/src/lib/mood.js");
  const m = captureMood({ scene: { id: "s", name: "Briefing", darkness: 0 }, lights: [], sounds: [], playlists: [] });
  assert.equal(m.lightsOn, null);
  assert.equal(m.ambientOn, null);
  assert.ok(!moodParts(m).some((p) => /light|Ambient/.test(p)));
  const n = captureMood({ scene: { id: "s", name: "Cave", darkness: 0 }, lights: [{ id: "l1", on: false }], sounds: [], playlists: [] });
  assert.deepEqual(n.lightsOn, []);
});
