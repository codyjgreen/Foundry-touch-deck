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
