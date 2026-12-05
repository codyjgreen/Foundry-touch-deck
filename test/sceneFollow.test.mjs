// Pages for a scene: which scene drives the deck, which page opens, which pages hide. Pure web helpers
// plus startSceneFollow driven by real signals.
import { test } from "node:test";
import assert from "node:assert/strict";
import { signal } from "@preact/signals";
import { currentSceneId, pageForScene, visiblePages, followStep, startSceneFollow, linkedTo, normalizeFollow } from "../web/src/lib/sceneFollow.js";

const st = (viewed = "cave", active = "town") => ({
  scene: { id: viewed, name: viewed === "cave" ? "Goblin Cave" : viewed, active: viewed === active },
  scenes: [{ id: "cave", name: "Goblin Cave", active: active === "cave" }, { id: "town", name: "Town", active: active === "town" }],
});
const pages = () => [
  { id: "main", name: "Main", buttons: [] },
  { id: "p-cave", name: "Cave", buttons: [], scenes: ["cave"], sceneNames: ["Goblin Cave"], hideOffScene: true },
  { id: "p-town", name: "Town", buttons: [], scenes: ["town"], sceneNames: ["Town"] },
  { id: "p-imp", name: "Imported", buttons: [], scenes: ["other-world-id"], sceneNames: ["Tavern"], hideOffScene: true },
];

test("currentSceneId: viewed, active (players' scene), off", () => {
  assert.equal(currentSceneId(st(), "viewed"), "cave");
  assert.equal(currentSceneId(st(), "active"), "town");
  assert.equal(currentSceneId(st(), "off"), null);
  assert.equal(currentSceneId({ scene: { id: "x", active: true }, scenes: [] }, "active"), "x", "active falls back to the viewed scene when it is the active one");
  assert.equal(currentSceneId({}, "viewed"), null);
  assert.equal(normalizeFollow("bogus"), "viewed");
});

test("pageForScene: id first, then scene name (layouts imported from another world)", () => {
  assert.equal(pageForScene(pages(), "cave")?.id, "p-cave");
  assert.equal(pageForScene(pages(), "tav1", "tavern")?.id, "p-imp");
  assert.equal(pageForScene(pages(), "nowhere", "Nowhere"), null);
  assert.equal(pageForScene(pages(), null), null);
  assert.equal(linkedTo(pages()[0], "cave", "Goblin Cave"), false);
});

test("visiblePages: hide-on-other-scenes pages only on their scene; never while editing; never all", () => {
  assert.deepEqual(visiblePages(pages(), "town", {}).map((p) => p.id), ["main", "p-town"]);
  assert.deepEqual(visiblePages(pages(), "cave", {}).map((p) => p.id), ["main", "p-cave", "p-town"]);
  assert.deepEqual(visiblePages(pages(), "t9", { name: "Tavern" }).map((p) => p.id), ["main", "p-town", "p-imp"]);
  assert.equal(visiblePages(pages(), "town", { editing: true }).length, 4);
  assert.equal(visiblePages(pages(), null).length, 4, "no scene known: nothing hides");
  const onlyHidden = [{ id: "a", scenes: ["cave"], hideOffScene: true }];
  assert.equal(visiblePages(onlyHidden, "town").length, 1);
});

test("followStep: switches only when the scene changes", () => {
  const base = { mode: "viewed", editing: false, pages: pages(), pageId: "main" };
  assert.deepEqual(followStep("town", { ...base, sceneId: "cave" }), { last: "cave", switchTo: "p-cave" });
  assert.deepEqual(followStep("cave", { ...base, sceneId: "cave" }), { last: "cave", switchTo: null }, "same scene: the GM's own page choice stays");
  assert.deepEqual(followStep("cave", { ...base, sceneId: null }), { last: "cave", switchTo: null }, "offline is not a change");
  assert.deepEqual(followStep("town", { ...base, sceneId: "cave", editing: true }), { last: "cave", switchTo: null }, "editing: remembered, no switch");
  assert.deepEqual(followStep("town", { ...base, sceneId: "cave", mode: "off" }), { last: "cave", switchTo: null });
  assert.deepEqual(followStep("cave", { ...base, sceneId: "x" }), { last: "x", switchTo: null }, "no linked page: stay");
  assert.deepEqual(followStep("town", { ...base, sceneId: "cave", pageId: "p-cave" }), { last: "cave", switchTo: null }, "already there");
});

test("startSceneFollow: opens the linked page when the viewed scene changes, then leaves the GM alone", () => {
  const mem = new Map();
  const storage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) };
  const state = signal(st("town"));
  const deck = signal({ pages: pages() });
  const deckPage = signal("main");
  const editing = signal(false);
  const follow = signal("viewed");
  const opened = [];
  const setDeckPage = (id) => { opened.push(id); deckPage.value = id; };
  const stop = startSceneFollow({ state, deck, deckPage, setDeckPage, editing, follow, storage });
  try {
    assert.deepEqual(opened, ["p-town"], "first sight of a scene with a page opens it");
    setDeckPage("main"); opened.length = 0;
    state.value = { ...st("town"), tokens: [1] }; // other state changes: no switch
    assert.deepEqual(opened, []);
    state.value = st("cave");
    assert.deepEqual(opened, ["p-cave"]);
    editing.value = true;
    state.value = st("town");
    assert.deepEqual(opened, ["p-cave"], "no switch while editing");
    editing.value = false;
    assert.deepEqual(opened, ["p-cave"], "finishing the edit doesn't jump either");
    setDeckPage("main"); opened.length = 0;
    follow.value = "active"; // players are on town, the last scene seen: nothing to do
    assert.deepEqual(opened, []);
    state.value = st("town", "cave"); // the players move to the cave while the GM keeps viewing town
    assert.deepEqual(opened, ["p-cave"]);
    follow.value = "off";
    state.value = st("town", "town");
    assert.deepEqual(opened, ["p-cave"], "off never switches");
    assert.equal(mem.get("ftd.followScene"), "town", "remembered per device, so a reload on the same scene doesn't switch");
  } finally { stop(); }
});

test("profiles: a page limited to some profiles shows only on those devices; never empty; all while editing", () => {
  const ps = [{ id: "a", buttons: [] }, { id: "b", buttons: [], profiles: ["ipad"] }, { id: "c", buttons: [], profiles: ["laptop"] }];
  assert.deepEqual(visiblePages(ps, null, { profile: "ipad" }).map((p) => p.id), ["a", "b"]);
  assert.deepEqual(visiblePages(ps, null, { profile: null }).map((p) => p.id), ["a", "b", "c"], "no profile: every page");
  assert.deepEqual(visiblePages(ps, null, { profile: "ipad", editing: true }).map((p) => p.id), ["a", "b", "c"]);
  assert.deepEqual(visiblePages([ps[2]], null, { profile: "ipad" }).map((p) => p.id), ["c"], "never hide everything");
});
