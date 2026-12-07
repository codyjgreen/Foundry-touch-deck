// Award XP (module integrations.js): done by the module itself, split evenly; TokenBar 14.01's silent award broke.
import { test } from "node:test";
import assert from "node:assert/strict";
import { splitXp } from "../module/scripts/integrations.js";

test("XP splits evenly and the remainder goes to the first characters", () => {
  assert.deepEqual(splitXp(300, 3), [100, 100, 100]);
  assert.deepEqual(splitXp(100, 3), [34, 33, 33]);
  assert.deepEqual(splitXp(1, 2), [1, 0]);
  assert.deepEqual(splitXp(50, 0), []);
});
