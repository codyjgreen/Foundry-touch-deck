// Mood ideas for the effect drop-downs, checked against JB2A free's real database (1,721 paths).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

globalThis.Sequencer = { Database: { getEntry: () => null } }; // no sound files in JB2A free
const { moodEffectGroups } = await import("../module/scripts/integrations.js");
const paths = JSON.parse(fs.readFileSync(new URL("./fixtures/jb2a-free-paths.json", import.meta.url), "utf8"));

const groups = moodEffectGroups(paths);
const names = groups.flatMap((g) => g.families.map((f) => f.name));
const familyPaths = groups.flatMap((g) => g.families.map((f) => f.path));

test("mood ideas are scene effects, not spell hits or placement markers", () => {
  for (const bad of ["template circle", "misty step", "cloud of daggers", "lightning bolt", "chain lightning", "spiritual weapon", "fireball", "firework", "energy attack", "drop shadow"]) {
    assert.ok(!names.some((n) => n.includes(bad)), `${bad} shouldn't be a mood idea`);
  }
  for (const good of ["ambient fog", "fog cloud", "darkness", "campfire", "wall of fire"]) assert.ok(names.some((n) => n.includes(good)), `${good} should be a mood idea`);
});

test("no two ideas in a group read the same", () => {
  for (const g of groups) {
    const seen = g.families.map((f) => f.name);
    assert.equal(new Set(seen).size, seen.length, `${g.label}: ${seen.join(", ")}`);
  }
  assert.equal(new Set(familyPaths).size, familyPaths.length, "a family appears in one group only");
});

test("fast on a big library (JB2A Patreon is about ten times this size)", () => {
  const big = Array.from({ length: 10 }, (_, i) => paths.map((p) => p.replace(/^jb2a\./, `jb2a.v${i}_`))).flat();
  const t = performance.now();
  moodEffectGroups(big);
  assert.ok(performance.now() - t < 400, `${Math.round(performance.now() - t)} ms for ${big.length} paths`);
});
