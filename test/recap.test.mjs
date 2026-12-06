// Session recap (module/scripts/recap.js): the summary text and natural 20/1 detection.
import { test } from "node:test";
import assert from "node:assert/strict";
import { summarize, naturals, diffEvents, retractEvents } from "../module/scripts/recap.js";

const t0 = Date.UTC(2026, 11, 5, 18);
test("a session's events become a short, Discord-friendly recap", () => {
  const events = [
    { k: "fight" }, { k: "dmg", name: "Hans", amount: 7, pc: true }, { k: "dmg", name: "Hans", amount: 5, pc: true }, { k: "dmg", name: "Goblin", amount: 9, pc: false },
    { k: "heal", name: "Hans", amount: 6, pc: true }, { k: "down", name: "Hans", pc: true }, { k: "crit", name: "Mira" }, { k: "crit", name: "Mira" }, { k: "fumble", name: "Hans" },
    { k: "fightEnd", rounds: 4 }, { k: "defeated", name: "Goblin" }, { k: "defeated", name: "Goblin" }, { k: "defeated", name: "Bugbear" },
    { k: "xp", name: "Hans", amount: 150 }, { k: "xp", name: "Mira", amount: 150 },
    { k: "item", name: "Mira", item: "Potion of Healing" }, { k: "coin", name: "Mira", coin: "gp", amount: 25 },
    { k: "time", seconds: 28800 },
  ];
  const r = summarize({ startedAt: t0, events }, { now: t0 + 3 * 3600_000 + 12 * 60_000, world: "WHAM" });
  for (const s of ["**Session recap — WHAM**", "3 h 12 min at the table", "1 fight (4 rounds). Defeated: Goblin ×2, Bugbear.", "Damage taken: Hans 12.",
    "Healing received: Hans 6.", "Dropped to 0 HP: Hans.", "Natural 20s: Mira ×2. Natural 1s: Hans.", "XP: +150 each (Hans, Mira).",
    "Loot: Mira: Potion of Healing, +25 gp.", "In-game time passed: 8 hours."]) assert.ok(r.text.includes(s), s);
  assert.ok(!r.text.includes("Goblin 9"), "only the party's damage is listed");
  assert.deepEqual(r.counts, { fights: 1, rounds: 4, defeated: 3, events: events.length });
});

test("an empty session says so", () => {
  assert.match(summarize({ startedAt: t0, events: [] }, { now: t0 }).text, /Nothing recorded yet/);
});

test("natural 20s and 1s count each kept d20", () => {
  const roll = (results) => ({ dice: [{ faces: 20, results }] });
  assert.deepEqual(naturals([roll([{ result: 20, active: true }])]), { nat20: 1, nat1: 0 });
  assert.deepEqual(naturals([roll([{ result: 20, active: false, discarded: true }, { result: 1, active: true }])]), { nat20: 0, nat1: 1 }, "disadvantage dropped the 20");
  assert.deepEqual(naturals([roll([{ result: 20 }]), roll([{ result: 20 }])]), { nat20: 2, nat1: 0 }, "two attacks on one card");
  assert.deepEqual(naturals([{ dice: [{ faces: 6, results: [{ result: 1 }] }] }]), { nat20: 0, nat1: 0 });
});

test("changes are read from the recorder's own before/after, temp HP included", () => {
  const before = { hp: { value: 5, total: 10 }, xp: 100, coin: { gp: 3 } };
  const after = { hp: { value: 0, total: 0 }, xp: 250, coin: { gp: 28, sp: -2 } };
  assert.deepEqual(diffEvents("Hans", true, before, after), [
    { k: "dmg", name: "Hans", amount: 10, pc: true }, { k: "down", name: "Hans", pc: true }, { k: "xp", name: "Hans", amount: 150 },
    { k: "coin", name: "Hans", coin: "gp", amount: 25 }, { k: "coin", name: "Hans", coin: "sp", amount: -2 },
  ]);
  assert.deepEqual(diffEvents("Goblin", false, before, after).map((e) => e.k), ["dmg", "down"], "no XP or coin for monsters");
  assert.deepEqual(diffEvents("Hans", true, null, after), [], "first sighting: nothing to compare");
});

test("an undone hit is taken out of the recap, not counted as healing", () => {
  const hp = (value) => ({ hp: { value, total: value } });
  const events = [{ k: "dmg", name: "Harry", amount: 4, pc: true }, { k: "dmg", name: "Harry", amount: 7, pc: true }, { k: "down", name: "Harry", pc: true }];
  // Undo of the 7-point hit that dropped Harry: 0 → 7.
  retractEvents(events, diffEvents("Harry", true, hp(0), hp(7)), hp(0), hp(7));
  assert.deepEqual(events, [{ k: "dmg", name: "Harry", amount: 4, pc: true }]);
  const r = summarize({ startedAt: 0, events }, { now: 60_000 });
  assert.match(r.text, /Harry 4/);
  assert.doesNotMatch(r.text, /Healing/);
  // Nothing to match (the hit was before this session): no healing recorded either.
  const none = [];
  retractEvents(none, diffEvents("Harry", true, hp(5), hp(9)), hp(5), hp(9));
  assert.deepEqual(none, []);
});

test("a fight ended just after Next turn rolled into a new round counts the rounds actually played", async () => {
  const { roundsFought } = await import("../module/scripts/recap.js");
  assert.equal(roundsFought(6, 0), 5, "5 full rounds, then Next turn opened round 6");
  assert.equal(roundsFought(6, 2), 6);
  assert.equal(roundsFought(1, 0), 1);
  assert.equal(roundsFought(0, 0), 0);
});
