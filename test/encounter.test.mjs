// Quick encounter (module/scripts/encounter.js): placement block, search ranking and challenge labels.
import { test, before } from "node:test";
import assert from "node:assert/strict";

let enc;
before(async () => {
  // challengeOf reads with foundry.utils.getProperty; a tiny stand-in is enough here.
  globalThis.foundry ??= { utils: { getProperty: (o, p) => p.split(".").reduce((x, k) => x?.[k], o) } };
  enc = await import("../module/scripts/encounter.js");
});

test("creatures are placed in a compact block of grid squares around the view's centre", () => {
  const spots = enc.blockPositions(5, { cx: 1000, cy: 1000, size: 100 });
  assert.equal(spots.length, 5);
  assert.ok(spots.every((p) => p.x % 100 === 0 && p.y % 100 === 0), "snapped to the grid");
  assert.equal(new Set(spots.map((p) => `${p.x},${p.y}`)).size, 5, "no two on the same square");
  const xs = spots.map((p) => p.x), ys = spots.map((p) => p.y);
  assert.ok(Math.max(...xs) - Math.min(...xs) <= 200 && Math.max(...ys) - Math.min(...ys) <= 100, "3 × 2 block");
});

test("search hits rank exact, then starts-with, then contains", () => {
  const r = enc.rankHits([{ name: "Hobgoblin" }, { name: "Goblin Boss" }, { name: "Goblin" }], "goblin");
  assert.deepEqual(r.map((x) => x.name), ["Goblin", "Goblin Boss", "Hobgoblin"]);
});

test("challenge reads D&D CR (fractions as 1/x) or PF2e level", () => {
  assert.equal(enc.challengeOf({ system: { details: { cr: 0.25 } } }).label, "CR 1/4");
  assert.equal(enc.challengeOf({ system: { details: { cr: 5 } } }).label, "CR 5");
  assert.equal(enc.challengeOf({ system: { details: { level: { value: 3 } } } }).label, "Level 3");
  assert.equal(enc.challengeOf({ system: {} }), null);
});

test("a block near the map's edge is shifted back inside the playable area", () => {
  const spots = enc.blockPositions(4, { cx: 50, cy: 50, size: 100 });
  const kept = enc.clampInto(spots, { x: 200, y: 200, width: 1000, height: 1000 }, 100);
  assert.ok(kept.every((p) => p.x >= 200 && p.y >= 200 && p.x <= 1100 && p.y <= 1100), JSON.stringify(kept));
  assert.equal(new Set(kept.map((p) => `${p.x},${p.y}`)).size, 4, "still four different squares");
});
