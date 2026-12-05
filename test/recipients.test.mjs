// Damage "apply" recipients and the combat "Next" marker (pure web helpers).
import { test } from "node:test";
import assert from "node:assert/strict";
import { pickRecipients, recipientsLabel } from "../web/src/lib/recipients.js";
import { nextUp } from "../web/src/lib/combat.js";

const targets = [{ id: "t9", name: "Ogre" }];
const selected = [{ tokenId: "hans", name: "Hans" }];

test("a roll's own targets win over GM targets and the selection", () => {
  const who = pickRecipients({ rollTargets: [{ tokenId: "golem", uuid: "Scene.s.Token.golem", name: "Golem" }, { tokenId: null, uuid: "Actor.pc", name: "Mira" }], targets, selected, speakerTokenId: "hans" });
  assert.deepEqual(who, { ids: ["golem"], uuids: ["Actor.pc"], names: ["Golem", "Mira"], to: "roll", self: false });
  assert.equal(recipientsLabel(who), "Apply to Golem, Mira");
});

test("no roll targets: the GM's targets, then the selection", () => {
  assert.equal(pickRecipients({ rollTargets: [], targets, selected }).to, "targets");
  const sel = pickRecipients({ targets: [], selected, speakerTokenId: "hans" });
  assert.deepEqual(sel.ids, ["hans"]);
  assert.equal(sel.self, true, "flags that the selection is the roller");
  assert.match(recipientsLabel(sel), /^Apply to selected: Hans \(who made this roll\)$/);
  assert.equal(pickRecipients({}).to, null);
});

test("roll targets without an id or uuid are ignored", () => {
  assert.equal(pickRecipients({ rollTargets: [{ name: "?" }], targets }).to, "targets");
});

test("Next mirrors Foundry: no skipping unless Skip Defeated is on, and 0 HP is never skipped", () => {
  const c = {
    started: true, current: "a", skipDefeated: false,
    combatants: [{ id: "a" }, { id: "elf", isNPC: true, down: true }, { id: "orc", defeated: true }, { id: "b" }],
  };
  assert.equal(nextUp(c).id, "elf", "a downed NPC still gets its turn in Foundry");
  assert.equal(nextUp({ ...c, current: "elf" }).id, "orc", "defeated is not skipped while the setting is off");
  assert.equal(nextUp({ ...c, current: "b" }).id, "a", "past the end: new round from the top");
  assert.equal(nextUp({ ...c, started: false }), null);
});

test("Next with Skip Defeated on: skips defeated, new round starts at the first one standing", () => {
  const c = {
    started: true, current: "elf", skipDefeated: true,
    combatants: [{ id: "dead1", defeated: true }, { id: "a" }, { id: "elf", down: true }, { id: "orc", defeated: true }],
  };
  assert.equal(nextUp(c).id, "a", "orc skipped, wraps, dead1 skipped");
  assert.equal(nextUp({ ...c, current: "a" }).id, "elf");
  const allDown = { started: true, current: "x", skipDefeated: true, combatants: [{ id: "x", defeated: true }, { id: "y", defeated: true }] };
  assert.equal(nextUp(allDown).id, "x", "Foundry falls back to the top when everyone is defeated");
});

test("quick-pick groups: only repeated non-PC names, numbered in scene order, biggest first", async () => {
  const { duplicateGroups, hpBand } = await import("../web/src/lib/combat.js");
  const toks = [
    { id: "a", name: "Goblin", hp: [7, 7] }, { id: "b", name: "Orc" }, { id: "c", name: "Goblin", hp: [0, 7] },
    { id: "d", name: "Hans", pc: true }, { id: "e", name: "Hans", pc: true }, { id: "f", name: "Wolf" }, { id: "g", name: "Wolf" }, { id: "h", name: "Goblin" },
  ];
  const g = duplicateGroups(toks);
  assert.deepEqual(g.map((x) => [x.name, x.tokens.map((t) => `${t.id}${t.n}`)]), [["Goblin", ["a1", "c2", "h3"]], ["Wolf", ["f1", "g2"]]]);
  assert.deepEqual([hpBand([7, 7]), hpBand([3, 7]), hpBand([1, 7]), hpBand([0, 7]), hpBand(null)], ["ok", "hurt", "bad", "down", null]);
});
