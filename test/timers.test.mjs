// Effect timers (module/scripts/timers.js): what's timed, what has run out, and each run-out announced once.
// Durations are shaped like Foundry v14 prepares them ({ value, units, remaining, expired, label }).
import { test } from "node:test";
import assert from "node:assert/strict";
import { timerOf, timersOn, newlyExpired } from "../module/scripts/timers.js";

const fx = (id, name, duration, extra = {}) => ({ id, name, img: "i.webp", duration, ...extra });
const rounds = (remaining, more = {}) => ({ value: 3, units: "rounds", remaining, expired: false, label: `${remaining} Rounds`, ...more });

test("only effects timed in rounds or turns, in a running combat, get a timer", () => {
  assert.equal(timerOf(fx("a", "Rage", { value: 60, units: "seconds", remaining: 60 })), null);
  assert.equal(timerOf(fx("b", "Bloodied", { value: null, units: "seconds", remaining: null, label: "None" })), null);
  assert.equal(timerOf(fx("c", "Bless", { value: 10, units: "rounds", remaining: Infinity })), null, "no combat: Foundry shows it as time");
  assert.deepEqual(timerOf(fx("d", "Bless", rounds(3))), { id: "d", name: "Bless", left: "3 Rounds", unit: "rounds", n: 3, short: "3r", expired: false });
  assert.equal(timerOf(fx("e", "Hex", { value: 2, units: "turns", remaining: 1 })).short, "1t");
  assert.equal(timerOf(fx("f", "Off", rounds(2), { disabled: true })), null);
  // Older cores: { type: "turns", remaining in rounds }.
  assert.equal(timerOf(fx("g", "Old", { type: "turns", remaining: 2 })).short, "2r");
});

test("an effect has run out below 0, at 0 without its own expiry event, or when Foundry marks it expired", () => {
  assert.equal(timerOf(fx("a", "Bless", rounds(0))).expired, true);
  assert.equal(timerOf(fx("a2", "Bless", rounds(0, { expiry: "turnStart" }))).expired, false, "ends at a set turn start, not yet");
  assert.equal(timerOf(fx("b", "Bless", rounds(-2))).left, "ends now");
  assert.equal(timerOf(fx("c", "Haste", rounds(1, { expired: true }))).expired, true);
});

test("the Fight list shows run-out first, then the soonest-ending", () => {
  const actor = { appliedEffects: [fx("a", "Long", rounds(9)), fx("b", "Soon", rounds(1)), fx("x", "Done", rounds(-1)), fx("c", "Aura", { units: "seconds", remaining: 5 })] };
  assert.deepEqual(timersOn(actor).map((t) => t.name), ["Done", "Soon", "Long"]);
});

test("each run-out effect is announced once, again only if re-applied", () => {
  const seen = new Set();
  const e = fx("e1", "Bless", rounds(0), { start: { round: 1, turn: 0, time: 100 } });
  const actor = { uuid: "Actor.h", name: "Hans", appliedEffects: [e] };
  const combatants = [{ name: "Hans", actor }, { name: "Empty", actor: null }];
  const [first] = newlyExpired(combatants, seen);
  assert.equal(first.name, "Bless");
  assert.equal(first.removable, false, "no uuid in this stand-in, so reminder only");
  assert.deepEqual(newlyExpired(combatants, seen), []);
  e.start = { round: 4, turn: 2, time: 400 }; // cast again
  assert.equal(newlyExpired(combatants, seen).length, 1);
});

test("only the creature's own effects can be removed; item effects are a reminder", () => {
  const actor = { uuid: "Actor.h", name: "Hans" };
  const own = fx("o", "Bless", rounds(-1), { uuid: "Actor.h.ActiveEffect.o", parent: actor, start: { round: 1 } });
  const item = fx("i", "Cloak", rounds(-1), { uuid: "Actor.h.Item.c.ActiveEffect.i", parent: { uuid: "Actor.h.Item.c" }, start: { round: 1 } });
  actor.appliedEffects = [own, item];
  const out = newlyExpired([{ name: "Hans", actor }], new Set());
  assert.deepEqual(out.map((x) => [x.name, x.removable]), [["Bless", true], ["Cloak", false]]);
  assert.equal(out[0].effectUuid, "Actor.h.ActiveEffect.o");
});

test("a 1-turn effect sorts before a 3-round one", () => {
  const actor = { appliedEffects: [fx("r", "Long", rounds(3)), fx("t", "Quick", { value: 1, units: "turns", remaining: 1 })] };
  assert.deepEqual(timersOn(actor, 4, 6).map((t) => t.name), ["Quick", "Long"]);
});

test("v14: an expired effect is also suppressed, and is still found and announced", () => {
  // What Foundry v14 reported on a real world: Bless 1 round, after the turn passed.
  const bless = fx("b", "Bless", { value: 1, units: "rounds", remaining: -0.17, expired: true, expiry: null, label: "Expired" }, { isSuppressed: true, uuid: "Actor.h.ActiveEffect.b" });
  assert.equal(timerOf(bless).expired, true);
  assert.equal(timerOf(fx("u", "Unequipped", rounds(3), { isSuppressed: true })), null, "suppressed but not expired: no timer");
  // appliedEffects leaves suppressed effects out, so the actor's full list must be used.
  const actor = { uuid: "Actor.h", name: "Hans", appliedEffects: [], allApplicableEffects: function* () { yield bless; } };
  bless.parent = actor;
  assert.equal(timersOn(actor)[0].expired, true);
  const out = newlyExpired([{ name: "Hans", actor }], new Set());
  assert.equal(out.length, 1);
  assert.equal(out[0].removable, true);
});
