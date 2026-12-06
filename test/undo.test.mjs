// Undo for HP and condition taps (web/src/lib/undo.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { undoPlan, runUndo, undoText } from "../web/src/lib/undo.js";

test("HP changes undo through Foundry's remembered HP", async () => {
  const plan = undoPlan("actor.hp", { value: 3, max: 10, undoId: "u1" });
  assert.deepEqual(plan, { kind: "hp", undoId: "u1" });
  let got = null;
  await runUndo(plan, { undoHp: (id) => { got = id; }, send: () => assert.fail("no send") });
  assert.equal(got, "u1");
  assert.equal(undoPlan("actor.hp", { value: 3 }), null, "nothing remembered, nothing to undo");
});

test("a condition is flipped back only on the creatures that changed", async () => {
  const plan = undoPlan("actor.condition", { statusId: "prone", on: true, count: 2, changed: [{ tokenId: "a" }, { actorId: "b" }] }, { sceneId: "S" });
  const sent = [];
  const r = await runUndo(plan, { undoHp: () => assert.fail("no hp"), send: (a, p) => sent.push([a, p]), sceneId: "S" });
  assert.deepEqual(r, { done: 2, failed: 0, skipped: 0 });
  assert.deepEqual(sent, [["actor.condition", { tokenId: "a", statusId: "prone", on: false }], ["actor.condition", { actorId: "b", statusId: "prone", on: false }]]);
  assert.equal(undoPlan("actor.condition", { statusId: "prone", on: true, changed: [] }), null);
  assert.equal(undoPlan("door.set", { ok: true }), null);
});

test("a condition undo is refused on another scene, and a partial one says so", async () => {
  const plan = undoPlan("actor.condition", { statusId: "prone", on: true, changed: [{ tokenId: "a" }, { tokenId: "b" }] }, { sceneId: "S" });
  const moved = await runUndo(plan, { undoHp: () => {}, send: () => assert.fail("not sent"), sceneId: "OTHER" });
  assert.equal(moved.reason, "scene");
  assert.match(undoText("Prone", moved).text, /scene has changed/);
  let n = 0;
  const partly = await runUndo(plan, { undoHp: () => {}, send: async () => { if (n++) throw new Error("gone"); }, sceneId: "S" });
  assert.deepEqual(partly, { done: 1, failed: 1, skipped: 0 });
  assert.match(undoText("Prone", partly).text, /Partly undone \(1 of 2\)/);
});
