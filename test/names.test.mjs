// Same-named creatures get numbers in the deck's lists (module state.js numberSameNames).
import { test } from "node:test";
import assert from "node:assert/strict";
import { numberSameNames } from "../module/scripts/state.js";

test("three Goblins become Goblin 1–3 by token id, whatever the order; unique names stay as they are", () => {
  const list = [{ id: "t3", name: "Goblin" }, { id: "t9", name: "Dragon" }, { id: "t1", name: "Goblin" }, { id: "t2", name: "Goblin" }];
  assert.deepEqual(numberSameNames(list, (x) => x.id).map((x) => x.name), ["Goblin 3", "Dragon", "Goblin 1", "Goblin 2"]);
});
