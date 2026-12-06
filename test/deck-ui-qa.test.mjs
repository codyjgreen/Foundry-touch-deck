import test from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_DECKS } from "../relay/src/decks.js";
import { addSuggestedPages, isStarterLayout, setupWizardSuggestions } from "../web/src/lib/pageBuilders.js";
import { keyProblems } from "../web/src/lib/status.js";
import * as pickers from "../web/src/lib/pickers.js";

test("only a genuinely empty or untouched layout offers first-run setup", () => {
  assert.equal(isStarterLayout(null), false);
  assert.equal(isStarterLayout(DEFAULT_DECKS), true);
  assert.equal(isStarterLayout({ ...DEFAULT_DECKS, rev: 2 }), false);
  assert.equal(isStarterLayout({ ...DEFAULT_DECKS, setup: { done: true } }), false);
  assert.equal(isStarterLayout({ pages: [], hotbar: [] }), true);
  assert.equal(isStarterLayout({ pages: [], hotbar: [{ id: "custom" }] }), false);
});

test("running setup twice replaces a builder page in place and preserves its ID", () => {
  const source = { kind: "suggested", id: "combat" };
  const doc = { pages: [{ id: "old", name: "Existing", source, profiles: ["gm"] }, { id: "custom" }] };
  const saved = addSuggestedPages(doc, [{ id: "new", name: " Renamed ", source, buttons: [] }], 42);
  assert.deepEqual(saved.pages.map((p) => p.id), ["old", "custom"]);
  assert.equal(saved.pages[0].name, "Renamed");
  assert.deepEqual(saved.pages[0].profiles, ["gm"]);
});

test("the macro suggestion is available but unchecked", () => {
  const pages = setupWizardSuggestions({}, { macros: [{ id: "one", name: "One" }] }, { pages: [] }, () => "page");
  assert.equal(pages.find((p) => p.id === "macros").checked, false);
});

test("out-of-scene lights are neutral while a global missing key still counts", () => {
  const lights = { action: "light.group", params: { group: "Hall" } };
  const macro = { action: "macro.execute", params: { name: "Gone" } };
  const page = { name: "Hall", scenes: ["hall"], buttons: [lights, macro] };
  const state = { scene: { id: "court", name: "Court" } };
  assert.deepEqual(keyProblems({ pages: [page] }, state, () => ({ missing: true })).map((p) => p.label), ["macro.execute"]);
});

test("linked macro edits keep the ID and destructive light setters require a capture", () => {
  const { actionDefaults, keyConfigurationError, setPickerField } = pickers;
  assert.deepEqual(setPickerField("macro.execute", { id: "keep", name: "Old" }, { key: "name", type: "text", clears: ["id"] }, "Edited"), { id: "keep", name: "Edited" });
  const light = { action: "light.set", params: { on: [], exact: true }, capture: "lights" };
  assert.match(keyConfigurationError(light.action, light, actionDefaults(light)), /capture/i);
  assert.equal(keyConfigurationError(light.action, light, { on: [], exact: true }), null);
  assert.match(keyConfigurationError("mood.apply", { local: true, picker: "mood" }, {}), /mood/i);
});

