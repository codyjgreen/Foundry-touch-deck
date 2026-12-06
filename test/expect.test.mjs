// Foundry's check of held taps sent late (module/scripts/expect.js), with the deck's side (offlineQueue.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { checkExpect, currentContext } from "../module/scripts/expect.js";
import { tapContext, contextKeys } from "../web/src/lib/offlineQueue.js";

const game = { sceneId: "S", combat: { id: "C", round: 2, turn: 1 }, selectedIds: ["a", "b"], targetIds: ["t"] };
const deckState = { scene: { id: "S" }, combat: { id: "C", round: 2, turn: 1 }, selected: [{ tokenId: "a" }, { tokenId: "b" }], targets: [{ id: "t" }] };

test("a tap made for the game as it is goes through, without _expect", () => {
  const p = checkExpect({ amount: 5, _expect: tapContext(deckState, "actor.hp") }, currentContext(game));
  assert.deepEqual(p, { amount: 5 });
});

test("ordinary taps (no _expect) are untouched", () => {
  const p = { a: 1 };
  assert.equal(checkExpect(p, currentContext(game)), p);
});

test("a held tap is refused with STALE when what it depends on changed", () => {
  const ctx = tapContext(deckState, "macro.execute");
  assert.throws(() => checkExpect({ _expect: ctx }, currentContext({ ...game, combat: { id: "C", round: 2, turn: 2 } })), (e) => e.code === "STALE" && /the turn/.test(e.message));
  assert.throws(() => checkExpect({ _expect: ctx }, currentContext({ ...game, targetIds: [] })), (e) => e.code === "STALE" && /targets/.test(e.message));
  // The first selected token matters (most actions use it), so a different order is a change.
  assert.throws(() => checkExpect({ _expect: ctx }, currentContext({ ...game, selectedIds: ["b", "a"] })), (e) => e.code === "STALE" && /selected/.test(e.message));
  assert.throws(() => checkExpect({ _expect: "x" }, currentContext(game)), (e) => e.code === "BAD_PARAMS");
  assert.throws(() => checkExpect({ _expect: { evil: 1 } }, currentContext(game)), (e) => e.code === "BAD_PARAMS");
});

test("taps only depend on what they use: music never, doors on the scene, next turn on the combat", () => {
  assert.deepEqual(contextKeys("audio.stopAll"), []);
  assert.deepEqual(contextKeys("door.set"), ["sceneId"]);
  assert.deepEqual(contextKeys("combat.next"), ["combat"]);
  assert.deepEqual(contextKeys("targets.damage"), ["sceneId", "targets"]);
  assert.equal(contextKeys("token.control").length, 4);
  // Stopping music held across a turn change still goes through.
  const ctx = tapContext(deckState, "audio.stopAll");
  assert.deepEqual(checkExpect({ _expect: ctx }, currentContext({ ...game, combat: null, selectedIds: [] })), {});
});
