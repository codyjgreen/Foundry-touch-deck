// PF2e: degrees of success for group damage, basic saves, Rest for the Night. Adapter run against stub actors.
import { test } from "node:test";
import assert from "node:assert/strict";
import { multiplierFor, toggleOutcome, initialSave, rowsFromPrep, rowAmount } from "../web/src/lib/groupDamage.js";

globalThis.CONFIG ??= {};
globalThis.game ??= { i18n: { localize: (s) => s }, settings: { get: () => null } };
const { Pf2eAdapter } = await import("../module/scripts/systems/pf2e.js");
const pf = new Pf2eAdapter();

test("basic saves: crit success none, success half, failure full, crit failure double", () => {
  assert.deepEqual(["critSuccess", "success", "failure", "critFailure"].map((o) => multiplierFor(o, "basic")), [0, 0.5, 1, 2]);
  assert.deepEqual(["critSuccess", "critFailure"].map((o) => multiplierFor(o, "half")), [0.5, 1], "non-basic: crits count as pass / fail");
  assert.deepEqual(["critSuccess", "success", "failure", "critFailure"].map((o) => pf.outcomeMultiplier(o, "basic")), [0, 0.5, 1, 2]);
  const rows = rowsFromPrep({ total: 20, save: { onSave: "basic" }, rows: [{ key: "a", save: { outcome: "critFailure" }, estimate: { full: 20, half: 10, double: 40 } }] });
  assert.equal(rowAmount(rows[0], 20), 40);
});

test("tapping a basic save's chip steps through all four degrees", () => {
  let r = { outcome: "failure", multiplier: 1 };
  const seen = [];
  for (let i = 0; i < 4; i++) { r = toggleOutcome(r, "basic"); seen.push([r.outcome, r.multiplier]); }
  assert.deepEqual(seen, [["success", 0.5], ["critSuccess", 0], ["critFailure", 2], ["failure", 1]]);
  assert.equal(toggleOutcome({ outcome: "critSuccess" }, "half").outcome, "failure", "non-basic: pass ↔ fail");
});

test("starting save in a PF2e world: Reflex, basic", () => {
  const opts = pf.saveOptions();
  assert.deepEqual(opts.map((o) => o.key), ["fortitude", "reflex", "will"]);
  assert.deepEqual(initialSave({}, opts, null, "pf2e"), { key: "reflex", dc: null, onSave: "basic", from: null, guessed: false });
  assert.equal(initialSave({}, [{ key: "dex" }], { key: "dex", onSave: "basic" }, "dnd5e").onSave, "half", "basic never carries into dnd5e");
});

test("rollSave maps PF2e degreeOfSuccess and passes the DC", async () => {
  const calls = [];
  const actor = { name: "Valeros", saves: { reflex: { roll: async (a) => { calls.push(a); return { total: 25, formula: "1d20+10", degreeOfSuccess: 3, dice: [{ total: 15 }] }; } } } };
  assert.deepEqual(await pf.rollSave(actor, { key: "reflex", dc: 15, mode: "adv", rollMode: "gm" }), { total: 25, formula: "1d20+10", nat: 15, outcome: "critSuccess" });
  assert.equal(calls[0].dc.value, 15);
  assert.equal(calls[0].rollTwice, "keep-higher");
  assert.equal(calls[0].skipDialog, true);
  await assert.rejects(pf.rollSave(actor, { key: "will" }), /no will save/);
});

test("a spell's basic save from its damage card", () => {
  const m = { item: { name: "Fireball", system: { defense: { save: { statistic: "reflex", basic: true } } }, spellcasting: { statistic: { dc: { value: 22 } } } } };
  assert.deepEqual(pf.messageSave(m), { abilities: ["reflex"], dc: 22, onSave: "basic", item: "Fireball" });
  assert.equal(pf.messageSave({ item: { name: "Sword", system: {} } }), null);
});

test("damage goes through actor.applyDamage; Rest for the Night for long rests, no short rest", async () => {
  const applied = [];
  const actor = { system: { attributes: { hp: { value: 30, max: 40, temp: 0 } } }, applyDamage: async (o) => { applied.push(o); actor.system.attributes.hp.value -= o.damage; } };
  const hp = await pf.applyDamage(actor, { document: { id: "t1" } }, { total: 9, multiplier: 2 });
  assert.deepEqual(applied[0], { damage: 18, token: { id: "t1" }, skipIWR: true });
  assert.equal(hp.value, 12);
  const rested = [];
  globalThis.game.pf2e = { actions: { restForTheNight: async (o) => rested.push(o) } };
  try {
    assert.equal(pf.canRest(), true);
    await pf.rest(actor, "long");
    assert.deepEqual(rested[0], { actors: [actor], skipDialog: true });
    await assert.rejects(pf.rest(actor, "short"), /no short rest/);
    const pc = { system: { attributes: { hp: { value: 10, max: 40 } }, details: { level: { value: 5 } }, abilities: { con: { mod: 3 } }, resources: { focus: { value: 0, max: 2 } } }, conditions: { active: [{ slug: "fatigued" }, { slug: "drained" }] } };
    assert.deepEqual(pf.restPreview(pc, "long"), ["HP 10 → 25", "2 focus points", "Fatigued ends", "Drained −1"]);
  } finally { delete globalThis.game.pf2e; }
});

test("party: a condition's value isn't shown twice (PF2e names already carry it), and martials get their class DC", () => {
  const actor = { conditions: { active: [{ id: "c1", name: "Drained 1", value: 1 }, { id: "c2", name: "Frightened", value: 2 }, { id: "c3", name: "Prone", value: null }] } };
  assert.deepEqual(pf.conditions(actor).map((c) => c.label), ["Drained 1", "Frightened 2", "Prone"]);
  const fighter = { system: { attributes: {} }, perception: { mod: 14 }, saves: { will: { mod: 12 } }, classDC: { dc: { value: 26 } }, spellcasting: { contents: [] } };
  assert.equal(pf.partyInfo(fighter).dc, 26);
  const cleric = { ...fighter, spellcasting: { contents: [{ statistic: { dc: { value: 27 } } }, { statistic: { dc: { value: 24 } } }, { statistic: null }] } };
  assert.equal(pf.partyInfo(cleric).dc, 27, "the best spell DC when there is one");
  assert.equal(pf.partyInfo({ ...fighter, classDC: null }).dc, null);
});
