// Asking players to roll their own dice (Party tab): who gets asked (module requests.js) and how answers fill in
// the results (web/src/lib/rollRequest.js).
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { applyResult, sortRows, stillWaiting } from "../web/src/lib/rollRequest.js";

let pickRollers;
before(async () => {
  globalThis.foundry ??= { utils: { getProperty: (o, p) => p.split(".").reduce((x, k) => x?.[k], o) } };
  ({ pickRollers } = await import("../module/scripts/requests.js"));
});

const actor = (id, owners) => ({ id, name: id, testUserPermission: (u) => owners.includes(u.id) });

test("each character is asked of an online player who owns it, preferring the one it's assigned to", () => {
  const users = [
    { id: "gm", isGM: true, active: true },
    { id: "ann", isGM: false, active: true, character: { id: "hans" } },
    { id: "bob", isGM: false, active: true, character: null },
    { id: "cat", isGM: false, active: false, character: { id: "mia" } },
  ];
  const out = pickRollers([actor("hans", ["bob", "ann", "gm"]), actor("mia", ["cat", "gm"]), actor("kit", ["bob"])], users);
  assert.deepEqual(out.map((x) => [x.actor.id, x.user?.id ?? null]), [["hans", "ann"], ["mia", null], ["kit", "bob"]]);
});

test("answers fill in the open request; stray answers are ignored", () => {
  const res = { label: "Perception", requestId: "r1", results: [
    { actorId: "a", name: "Ann", player: "P1", waiting: true },
    { actorId: "b", name: "Bob", player: "P2", waiting: true },
    { actorId: "c", name: "Cat", offline: true },
  ] };
  assert.equal(stillWaiting(res), 2);
  let next = applyResult(res, { requestId: "r1", actorId: "b", total: 17 });
  assert.equal(next.results[0].name, "Bob", "a total goes to the top");
  assert.equal(next.results[0].total, 17);
  assert.equal(stillWaiting(next), 1);
  next = applyResult(next, { requestId: "r1", actorId: "a", declined: true });
  assert.equal(next.results.find((x) => x.actorId === "a").declined, true);
  assert.equal(stillWaiting(next), 0);
  assert.equal(applyResult(next, { requestId: "old", actorId: "c", total: 20 }), next, "another request's answer");
  assert.equal(applyResult(null, { requestId: "r1" }), null);
});

test("rows sort by total, then waiting, then no answer", () => {
  const rows = sortRows([{ actorId: "x" }, { actorId: "w", waiting: true }, { actorId: "lo", total: 5 }, { actorId: "hi", total: 19 }]);
  assert.deepEqual(rows.map((r) => r.actorId), ["hi", "lo", "w", "x"]);
});

test("a player who left resolves to offline; a row the GM already rolled keeps the GM's roll", async () => {
  const { applyResult } = await import("../web/src/lib/rollRequest.js");
  const res = { requestId: "r1", results: [
    { actorId: "a", name: "Nyx", player: "azura", waiting: true },
    { actorId: "b", name: "Pocket", total: 12, byGm: true },
  ] };
  const left = applyResult(res, { requestId: "r1", actorId: "a", total: null, offline: true });
  const nyx = left.results.find((x) => x.actorId === "a");
  assert.equal(nyx.offline, true);
  assert.equal(nyx.waiting, undefined);
  const late = applyResult(res, { requestId: "r1", actorId: "b", total: 3 });
  assert.equal(late.results.find((x) => x.actorId === "b").total, 12);
});
