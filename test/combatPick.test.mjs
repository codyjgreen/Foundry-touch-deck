// Which combat the deck drives (module/scripts/combatPick.js). QA: an old fight on another scene was being driven.
import { test } from "node:test";
import assert from "node:assert/strict";
import { pickCombat } from "../module/scripts/combatPick.js";

const c = (id, sceneId, extra = {}) => ({ id, sceneId, active: false, started: false, tokenSceneIds: [], ...extra });

test("a fight on another scene is never picked, even if it is active", () => {
  const old = c("krak", "krakScene", { active: true, started: true, tokenSceneIds: ["krakScene"] });
  assert.equal(pickCombat([old], "newScene"), null);
});

test("an unlinked combat counts only when empty or when someone in it is on this scene", () => {
  const oldLoose = c("old", null, { active: true, started: true, tokenSceneIds: ["krakScene"] });
  const fresh = c("fresh", null);
  assert.equal(pickCombat([oldLoose], "newScene"), null);
  assert.equal(pickCombat([oldLoose, fresh], "newScene").id, "fresh");
  assert.equal(pickCombat([oldLoose], "krakScene").id, "old");
});

test("on the scene: linked beats unlinked; active, then started, then newest", () => {
  const list = [c("a", "s"), c("b", "s", { started: true }), c("loose", null, { active: true })];
  assert.equal(pickCombat(list, "s").id, "b");
  assert.equal(pickCombat([...list, c("d", "s", { active: true })], "s").id, "d");
  assert.equal(pickCombat([c("a", "s"), c("z", "s")], "s").id, "z");
  assert.equal(pickCombat(list, null), null);
});

test("deckCombat: a new scene with no fight has no combat (never the old fight on the players' scene)", async () => {
  const { deckCombat } = await import("../module/scripts/combatPick.js");
  const old = { id: "krak", scene: { id: "B" }, active: true, started: true, combatants: [] };
  const saved = { game: globalThis.game, canvas: globalThis.canvas };
  globalThis.game = { combats: { contents: [old] }, scenes: { active: { id: "B" } } };
  globalThis.canvas = { scene: { id: "A" } };
  try {
    assert.equal(deckCombat(), null, "viewing A");
    globalThis.canvas = { scene: null };
    assert.equal(deckCombat(), old, "no viewed scene: the active scene's fight");
  } finally { globalThis.game = saved.game; globalThis.canvas = saved.canvas; }
});

test("withCombat: overlapping calls each see their own fight and leave Foundry's getter alone", async () => {
  const { withCombat } = await import("../module/scripts/combatPick.js");
  const saved = globalThis.game;
  const original = { id: "tracker" };
  const g = {};
  Object.defineProperty(g, "combat", { value: original, writable: true, configurable: true });
  globalThis.game = g;
  try {
    const A = { id: "A" }, B = { id: "B" };
    let release;
    const gate = new Promise((r) => { release = r; });
    const seen = [];
    const pa = withCombat(A, async () => { seen.push(game.combat.id); await gate; seen.push(game.combat.id); });
    const pb = withCombat(B, async () => { seen.push(game.combat.id); });
    await new Promise((r) => setTimeout(r, 10));
    release();
    await Promise.all([pa, pb]);
    assert.deepEqual(seen, ["A", "A", "B"]);
    assert.equal(game.combat, original);
  } finally { globalThis.game = saved; }
});

test("sceneCombat: two taps at the start of a fight share one new encounter", async () => {
  const { sceneCombat } = await import("../module/scripts/combatPick.js");
  const saved = { game: globalThis.game, canvas: globalThis.canvas, Combat: globalThis.Combat };
  let made = 0;
  globalThis.game = { combats: { contents: [] } };
  globalThis.canvas = { scene: { id: "A" } };
  globalThis.Combat = { create: async () => { made++; await new Promise((r) => setTimeout(r, 5)); return { id: `c${made}` }; } };
  try {
    const [a, b] = await Promise.all([sceneCombat({ id: "A" }), sceneCombat({ id: "A" })]);
    assert.equal(made, 1);
    assert.equal(a, b);
  } finally { Object.assign(globalThis, saved); }
});
