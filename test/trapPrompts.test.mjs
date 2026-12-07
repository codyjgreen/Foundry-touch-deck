// Trapwright's GM cards on the deck: a trap spotted (show it or keep it hidden) and trap damage waiting for Apply.
import { test } from "node:test";
import assert from "node:assert/strict";
import { trapPrompts, TRAP_PROMPT_LIMIT, TRAP_ACTIONS } from "../module/scripts/traps.js";

const NOW = Date.UTC(2026, 11, 7, 18, 0);
const names = { "Scene.s.Token.nyx": "Nyx", "Scene.s.Region.r.RegionBehavior.b": "Collapsing Roof" };
const nameOf = (uuid) => names[uuid] ?? null;

const sighting = (id, extra = {}) => ({
  id, timestamp: NOW - 60_000,
  content: `<div class="trapwright-sighting"><p><strong>Nyx spotted Collapsing Roof.</strong><br>Passive Perception 19 vs DC 11</p><p class="trapwright-sighting-note">The players don't know yet.</p></div>`,
  flags: { trapwright: { sighting: { behavior: "Scene.s.Region.r.RegionBehavior.b", token: "Scene.s.Token.nyx", userIds: ["u1"], names: "Jo", answer: null, ...extra } } },
});
const damage = (id, targets, extra = {}) => ({
  id, timestamp: NOW - 30_000,
  content: `<div class="trapwright-result"><h3>Poisoned Darts &amp; Co</h3><ul class="trapwright-results">`
    + `<li><span><strong>Nyx</strong> — Dexterity save 9 vs DC 13: failure · takes 7 piercing before resistances · Poisoned</span><button type="button" class="trapwright-apply" data-trapwright-apply="0">Apply</button></li>`
    + `<li><span><strong>Wren</strong> — Dexterity save 18 vs DC 13: success · no damage</span></li>`
    + `<li><span><strong>Bram</strong> — Dexterity save 4 vs DC 13: failure · takes 5 piercing before resistances</span><button type="button" class="trapwright-apply" data-trapwright-apply="1">Apply</button></li></ul></div>`,
  flags: { trapwright: { damage: { targets } } },
  ...extra,
});

test("an unanswered sighting card becomes a prompt with the three choices", () => {
  const [p] = trapPrompts([sighting("m1")], { now: NOW, nameOf });
  assert.deepEqual(p, {
    id: "m1", kind: "sighting", at: NOW - 60_000, trap: "Collapsing Roof", token: "Nyx", players: "Jo",
    headline: "Nyx spotted Collapsing Roof.", detail: "Passive Perception 19 vs DC 11",
  });
});

test("answered sightings and fully applied damage are left out", () => {
  const list = trapPrompts([
    sighting("m1", { answer: "keep" }),
    damage("m2", [{ name: "Nyx", applied: true }]),
  ], { now: NOW, nameOf });
  assert.deepEqual(list, []);
});

test("a damage card lists only the creatures still waiting, with their line from the card", () => {
  const [p] = trapPrompts([damage("m3", [{ name: "Nyx", applied: false }, { name: "Bram", applied: true }])], { now: NOW, nameOf });
  assert.equal(p.kind, "damage");
  assert.equal(p.trap, "Poisoned Darts & Co");
  assert.deepEqual(p.targets, [{ index: 0, name: "Nyx", detail: "Dexterity save 9 vs DC 13: failure · takes 7 piercing before resistances · Poisoned" }]);
});

test("newest first, old cards dropped, and at most a handful", () => {
  const many = Array.from({ length: TRAP_PROMPT_LIMIT + 3 }, (_, i) => ({ ...sighting(`s${i}`), timestamp: NOW - i * 1000 }));
  const old = { ...sighting("old"), timestamp: NOW - 3 * 60 * 60 * 1000 };
  const list = trapPrompts([old, ...many.slice().reverse()], { now: NOW, nameOf });
  assert.equal(list.length, TRAP_PROMPT_LIMIT);
  assert.equal(list[0].id, "s0");
  assert.ok(!list.some((p) => p.id === "old"));
});

test("names fall back to the card text when the trap or token is gone, and other messages are ignored", () => {
  const [p] = trapPrompts([{ id: "x", timestamp: NOW, content: "<p>hello</p>", flags: {} }, sighting("m4")], { now: NOW, nameOf: () => null });
  assert.equal(p.id, "m4");
  assert.equal(p.trap, null);
  assert.equal(p.token, null);
  assert.equal(p.headline, "Nyx spotted Collapsing Roof.");
});

/** A world with Trapwright (old or new) and one card in chat. */
function world({ answers = true, active = true } = {}) {
  const calls = [];
  const card = { id: "c1" };
  const api = { placeTrap() {} };
  if (answers) {
    api.answerSighting = async (m, choice) => { calls.push(["sighting", m.id, choice]); return choice; };
    api.applyDamage = async (m, which) => { calls.push(["apply", m.id, which]); return which === "all" ? [0, 2] : [which]; };
  }
  globalThis.game = {
    modules: new Map([["trapwright", { active, api }]]),
    messages: new Map([["c1", card]]),
  };
  return calls;
}

test("the deck's answers go through Trapwright's API with the card", async () => {
  const calls = world();
  assert.deepEqual(await TRAP_ACTIONS["trap.sighting"]({ messageId: "c1", choice: "finder" }), { answered: "finder" });
  assert.deepEqual(await TRAP_ACTIONS["trap.apply"]({ messageId: "c1", which: "all" }), { applied: 2 });
  assert.deepEqual(await TRAP_ACTIONS["trap.apply"]({ messageId: "c1", which: "1" }), { applied: 1 });
  assert.deepEqual(calls, [["sighting", "c1", "finder"], ["apply", "c1", "all"], ["apply", "c1", 1]]);
});

test("bad choices, deleted cards and an older Trapwright are refused with a reason", async () => {
  world();
  await assert.rejects(TRAP_ACTIONS["trap.sighting"]({ messageId: "c1", choice: "everyone!" }), (e) => e.code === "BAD_PARAMS");
  await assert.rejects(TRAP_ACTIONS["trap.apply"]({ messageId: "c1", which: "some" }), (e) => e.code === "BAD_PARAMS");
  await assert.rejects(TRAP_ACTIONS["trap.apply"]({ messageId: "gone" }), (e) => e.code === "NOT_FOUND");
  world({ answers: false });
  await assert.rejects(TRAP_ACTIONS["trap.sighting"]({ messageId: "c1", choice: "keep" }), (e) => e.code === "NOT_AVAILABLE" && /0\.2\.1/.test(e.message));
  world({ active: false });
  await assert.rejects(TRAP_ACTIONS["trap.apply"]({ messageId: "c1" }), (e) => e.code === "NOT_AVAILABLE");
  delete globalThis.game;
});
