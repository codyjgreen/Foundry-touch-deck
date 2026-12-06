// Token lock: the Token tab stays on one token (web/src/lib/tokenLock.js), and Foundry keeps sending its sheet
// while a deck asks for it (module/scripts/watch.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { lockedCard } from "../web/src/lib/tokenLock.js";
import { watch, watchedIds, WATCH_MS } from "../module/scripts/watch.js";

const st = (over = {}) => ({ scene: { id: "S1" }, tokens: [{ id: "a" }, { id: "b" }], selected: [], watched: [], ...over });
const lock = { tokenId: "a", sceneId: "S1", name: "Harry" };

test("the locked token's sheet comes from the selection or the watched list, whatever else is selected", () => {
  assert.equal(lockedCard(st(), null), null);
  assert.deepEqual(lockedCard(st({ selected: [{ tokenId: "b", name: "Goblin" }], watched: [{ tokenId: "a", name: "Harry" }] }), lock), { status: "ok", card: { tokenId: "a", name: "Harry" } });
  assert.equal(lockedCard(st({ selected: [{ tokenId: "a", name: "Harry" }] }), lock).card.name, "Harry");
});

test("a locked token that can't be shown says why", () => {
  assert.equal(lockedCard(st(), lock).status, "loading", "on the scene, sheet not here yet");
  assert.equal(lockedCard(st({ tokens: [{ id: "b" }] }), lock).status, "gone");
  assert.equal(lockedCard(st({ scene: { id: "S2" } }), lock).status, "otherScene");
  assert.equal(lockedCard(st({ scene: null }), lock).status, "otherScene");
});

test("Foundry keeps a watched token for a few minutes after the last ask", () => {
  const t0 = 1_000_000;
  watch(["x1"], t0);
  assert.ok(watchedIds(t0 + WATCH_MS - 1).has("x1"));
  assert.ok(!watchedIds(t0 + WATCH_MS).has("x1"), "forgotten once the ask expires");
  watch(["x2"], t0);
  watch(["x2"], t0 + WATCH_MS - 10); // asked again
  assert.ok(watchedIds(t0 + WATCH_MS + 10).has("x2"));
  assert.throws(() => watch("x3", t0), /list of strings/);
});
