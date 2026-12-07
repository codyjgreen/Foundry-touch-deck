// Taps held while Foundry is unreachable: what is held, for how long, and how it's sent.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createQueue, queueable, tapContext, sameContext } from "../web/src/lib/offlineQueue.js";

test("only game-changing taps are held", () => {
  for (const a of ["combat.next", "door.set", "light.group", "audio.playlist", "scene.darkness", "game.pause", "macro.execute", "actor.hp", "targets.damage", "token.target", "view.ping", "sequence.run"]) assert.ok(queueable(a), a);
  for (const a of ["state.get", "journal.page", "actor.statblock", "fx.search".replace("fx.", "x."), "setup.inspect", "damage.prepare", "party.restPreview", "relay.info"]) assert.ok(!queueable(a), a);
});

test("held taps are sent in order when the connection is back; older than 90 s are dropped", async () => {
  let t = 0;
  const q = createQueue({ now: () => t });
  assert.equal(q.add("door.set", { wallId: "a" }), true);
  t = 15000; q.add("combat.next", {});
  t = 60000; q.add("light.all", { on: true });
  assert.equal(q.add("state.get", {}), false);
  t = 94000; // the door tap is 94 s old now, the others under 90 (a GM reload on a big world took up to 77 s)
  const sent = [];
  const r = await q.flush(async (a) => { sent.push(a); });
  assert.deepEqual(sent, ["combat.next", "light.all"]);
  assert.deepEqual(r, { sent: 2, dropped: 1, failed: 0, unknown: 0 });
  assert.equal(q.size, 0);
});

test("if the connection drops again mid-flush, the rest stay held; a refused tap is counted, not retried", async () => {
  let t = 0;
  const q = createQueue({ now: () => t });
  q.add("door.set", {}); q.add("combat.next", {}); q.add("light.all", {});
  const r = await q.flush(async (a) => {
    if (a === "door.set") throw Object.assign(new Error("Door not found"), { code: "NOT_FOUND" });
    if (a === "combat.next") throw Object.assign(new Error("gone"), { code: "DISCONNECTED" });
  });
  assert.deepEqual(r, { sent: 0, dropped: 0, failed: 1, unknown: 0 });
  assert.deepEqual(q.items.map((x) => x.action), ["combat.next", "light.all"]);
  const max = createQueue({ max: 2 });
  assert.ok(max.add("door.set", {}) && max.add("door.set", {}));
  assert.equal(max.add("door.set", {}), false, "full");
  assert.equal(max.clear(), 2);
});

test("expire() drops taps past their time without sending anything", () => {
  let t = 0;
  const q = createQueue({ now: () => t, ttl: 1000 });
  q.add("combat.next", {});
  t = 500; q.add("actor.hp", {});
  t = 1200;
  assert.equal(q.expire(), 1);
  assert.equal(q.size, 1);
});

test("a tap that lost its answer is never resent, and stale-context taps are skipped", async () => {
  let t = 0;
  const q = createQueue({ now: () => t, ttl: 1000 });
  q.add("actor.hp", { d: -5 }, { sceneId: "A" });
  q.add("combat.next", {}, { sceneId: "B" });
  q.add("door.set", {}, { sceneId: "A" });
  const sent = [];
  const r = await q.flush(async (a) => {
    sent.push(a);
    if (a === "actor.hp") throw Object.assign(new Error("lost"), { code: "CONNECTION_LOST" });
  }, { stillValid: (ctx) => ctx.sceneId === "A" });
  assert.deepEqual(sent, ["actor.hp", "door.set"], "scene-B tap skipped");
  assert.deepEqual(r, { sent: 1, dropped: 1, failed: 0, unknown: 1 });
  assert.equal(q.size, 0, "the unknown tap is not kept for another try");
});

test("each tap's age is checked just before it is sent", async () => {
  let t = 0;
  const q = createQueue({ now: () => t, ttl: 1000 });
  q.add("combat.next", {}); t = 100; q.add("door.set", {});
  t = 900;
  const sent = [];
  const r = await q.flush(async (a) => { sent.push(a); t += 300; }); // the first send is slow
  assert.deepEqual(sent, ["combat.next"], "door.set went stale (1100 ms) while the first was sending");
  assert.equal(r.dropped, 1);
});

test("a tap's context covers scene, combat turn, selected and targeted tokens", () => {
  const st = { scene: { id: "S" }, combat: { id: "C", round: 2, turn: 1 }, selected: [{ id: "b" }, { id: "a" }], targets: [{ id: "t" }] };
  const ctx = tapContext(st);
  assert.ok(sameContext(ctx, tapContext({ ...st, targets: [{ id: "t" }] })));
  assert.ok(!sameContext(ctx, tapContext({ ...st, selected: [{ id: "a" }, { id: "b" }] })), "the first selected token matters");
  assert.ok(!sameContext(ctx, tapContext({ ...st, combat: { id: "C", round: 2, turn: 2 } })));
  assert.ok(!sameContext(ctx, tapContext({ ...st, targets: [] })));
  assert.ok(!sameContext(ctx, tapContext({ ...st, scene: { id: "X" } })));
  assert.ok(!sameContext(null, ctx));
});

test("Discard during a send that goes offline doesn't put the tap back", async () => {
  const q = createQueue({ now: () => 0 });
  q.add("door.set", {});
  const r = await q.flush(async () => { q.clear(); const e = new Error("x"); e.code = "DISCONNECTED"; throw e; });
  assert.equal(r.sent, 0);
  assert.equal(q.size, 0);
});
