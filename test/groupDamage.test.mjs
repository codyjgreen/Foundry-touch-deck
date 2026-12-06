// Group damage with saves: the table maths in the deck. Pure web helpers.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  multiplierFor, rowsFromPrep, rowAmount, toggleOutcome, toggleMultiplier, isImmune, sumRows, applyPayload, initialSave, applyPlayerSave,
} from "../web/src/lib/groupDamage.js";

const prep = (onSave = "half") => ({
  total: 20, save: { key: "dex", label: "Dexterity", dc: 15, onSave },
  rows: [
    { key: "tok1", tokenId: "tok1", uuid: "Scene.s.Token.tok1", name: "Goblin", pc: false, save: { total: 9, outcome: "failure" }, estimate: { full: 10, half: 5, double: 20 } },
    { key: "Actor.pc1", tokenId: null, uuid: "Actor.pc1", name: "Sera", pc: true, save: { total: 17, outcome: "success" }, estimate: { full: 20, half: 10, double: 40 } },
    { key: "tok2", tokenId: "tok2", uuid: null, name: "Imp", pc: false, save: null, error: "cancelled", estimate: { full: 0, half: 0, double: 0 } },
  ],
});

test("multiplier per save outcome and spell rule", () => {
  assert.equal(multiplierFor("failure", "half"), 1);
  assert.equal(multiplierFor("success", "half"), 0.5);
  assert.equal(multiplierFor("success", "none"), 0);
  assert.equal(multiplierFor("success", "full"), 1);
  assert.equal(multiplierFor(null, "half"), 1, "no result counts as failed");
});

test("rows from prepare: multipliers follow each save; amounts use the resistance-aware estimate", () => {
  const rows = rowsFromPrep(prep());
  assert.deepEqual(rows.map((r) => r.multiplier), [1, 0.5, 1]);
  assert.deepEqual(rows.map((r) => rowAmount(r, 20)), [10, 10, 0]);
  assert.equal(sumRows(rows, 20), 20);
  assert.deepEqual(rowsFromPrep(prep("none")).map((r) => rowAmount(r, 20)), [10, 0, 0], "no damage on a save");
  const noSave = rowsFromPrep({ ...prep(), save: null });
  assert.deepEqual(noSave.map((r) => r.multiplier), [1, 1, 1]);
});

test("an unknown estimate falls back to plain maths; a typed amount wins and is floored", () => {
  assert.equal(rowAmount({ multiplier: 0.5, estimate: {} }, 15), 7);
  assert.equal(rowAmount({ multiplier: 0.25, estimate: { full: 15 } }, 15), 3);
  assert.equal(rowAmount({ multiplier: 1, override: 12.7, estimate: { full: 3 } }, 15), 12);
  assert.equal(rowAmount({ multiplier: 1, override: "", estimate: { full: 3 } }, 15), 3, "empty box: back to the estimate");
});

test("flip pass/fail resets the multiplier and any typed amount; Half/Double toggle back to the save's", () => {
  const [gob] = rowsFromPrep(prep());
  const passed = toggleOutcome({ ...gob, override: 4 }, "half");
  assert.deepEqual([passed.outcome, passed.multiplier, passed.override], ["success", 0.5, null]);
  assert.equal(toggleOutcome(passed, "half").outcome, "failure");
  const doubled = toggleMultiplier(gob, 2, "half");
  assert.equal(doubled.multiplier, 2);
  assert.equal(toggleMultiplier(doubled, 2, "half").multiplier, 1, "pressing ×2 again goes back to the save result");
  assert.equal(toggleMultiplier({ ...passed, multiplier: 0.5 }, 0.5, "half").multiplier, 0.5, "a passed save's own half stays half");
  assert.equal(toggleMultiplier({ outcome: null, multiplier: 2 }, 2, "half", false).multiplier, 1);
});

test("immune note only when the estimate is 0 for real damage", () => {
  const rows = rowsFromPrep(prep());
  assert.equal(isImmune(rows[2], 20), true);
  assert.equal(isImmune(rows[0], 20), false);
  assert.equal(isImmune({ ...rows[2], override: 5 }, 20), false);
  assert.equal(isImmune({ ...rows[2], multiplier: 0 }, 20), false, "zero because of a save, not immunity");
});

test("apply payload: token id when on the scene, uuid otherwise; overrides only when typed", () => {
  const rows = rowsFromPrep(prep());
  rows[2].override = 3;
  const p = applyPayload({ parts: [{ total: 20, type: "fire" }], total: 20 }, rows);
  assert.deepEqual(p.rows, [
    { tokenId: "tok1", uuid: undefined, name: "Goblin", multiplier: 1, override: undefined },
    { tokenId: undefined, uuid: "Actor.pc1", name: "Sera", multiplier: 0.5, override: undefined },
    { tokenId: "tok2", uuid: undefined, name: "Imp", multiplier: 1, override: 3 },
  ]);
  assert.deepEqual(p.parts, [{ total: 20, type: "fire" }]);
  assert.equal(applyPayload({ total: 7 }, []).parts, undefined);
});

test("starting save: the spell's, else the last one used, else Dexterity; healing has none", () => {
  const opts = [{ key: "str" }, { key: "dex" }, { key: "wis" }];
  assert.deepEqual(initialSave({ save: { abilities: ["wis"], dc: 14, onSave: "none", item: "Sacred Flame" } }, opts),
    { key: "wis", dc: 14, onSave: "none", from: "Sacred Flame", guessed: false });
  assert.deepEqual(initialSave({}, opts, { key: "str", dc: 12, onSave: "half" }), { key: "str", dc: 12, onSave: "half", from: null, guessed: false });
  assert.equal(initialSave({}, opts).key, "dex");
  assert.equal(initialSave({}, opts, { key: "gone" }).key, "dex");
  assert.equal(initialSave({ heal: true }, opts), null);
  assert.equal(initialSave({}, []), null, "a system with no saves");
});

test("resulting HP per row: temp HP first, never below 0, healing capped at max", async () => {
  const { hpAfter } = await import("../web/src/lib/groupDamage.js");
  assert.equal(hpAfter([17, 35, 0], 14), 3);
  assert.equal(hpAfter([5, 5, 0], 14), 0);
  assert.equal(hpAfter([10, 20, 4], 6), 8, "4 temp, then 2 HP");
  assert.equal(hpAfter([10, 20, 4], 3), 10, "all in temp");
  assert.equal(hpAfter([18, 20, 0], 5, true), 20);
});

test("a player's own save fills only their waiting row and sets the outcome against the DC", () => {
  const rows = [
    { key: "a", actorId: "A", ask: true, multiplier: 1 },
    { key: "b", actorId: "B", ask: true, multiplier: 1 },
    { key: "c", actorId: "C", multiplier: 1, save: { total: 3, outcome: "failure" }, outcome: "failure" },
  ];
  const out = applyPlayerSave(rows, { actorId: "A", total: 16 }, 15, "half");
  assert.equal(out[0].ask, false);
  assert.equal(out[0].save.total, 16);
  assert.equal(out[0].outcome, "success");
  assert.equal(out[0].multiplier, 0.5);
  assert.equal(out[1], rows[1]);
  assert.equal(out[2], rows[2]);
  const fail = applyPlayerSave(rows, { actorId: "B", total: 9 }, 15, "half");
  assert.equal(fail[1].outcome, "failure");
  assert.equal(fail[1].multiplier, 1);
});

test("no DC: the player's total shows and the GM decides; a player who left stops the wait", () => {
  const rows = [{ key: "a", actorId: "A", ask: true, multiplier: 1 }];
  const noDc = applyPlayerSave(rows, { actorId: "A", total: 12 }, null);
  assert.equal(noDc[0].save.total, 12);
  assert.equal(noDc[0].outcome, null);
  const left = applyPlayerSave(rows, { actorId: "A", offline: true }, 15);
  assert.equal(left[0].ask, false);
  assert.match(left[0].error, /left/);
  // A row the GM already rolled for is not overwritten by a late answer.
  const done = applyPlayerSave([{ ...rows[0], ask: false, save: { total: 4 } }], { actorId: "A", total: 20 }, 15);
  assert.equal(done[0].save.total, 4);
});
