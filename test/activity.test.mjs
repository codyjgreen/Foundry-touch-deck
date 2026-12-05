// The deck's activity log: what gets recorded, how it's summarised, the size cap, and the text export.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createActivity, summarize } from "../web/src/lib/activity.js";

const memStore = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }; };

test("summarize keeps params short and drops secrets", () => {
  assert.equal(summarize({ wallId: "abc", state: "open" }), "wallId=abc state=open");
  assert.equal(summarize({ pin: "1234", secret: "x", session: "y", tokenId: "t1" }), "tokenId=t1");
  assert.equal(summarize({ items: [1, 2, 3], o: { a: 1 }, long: "x".repeat(60) }), `items=[3] o={…} long=${"x".repeat(37)}…`);
});

test("routine reads are skipped when they succeed but logged when they fail; actions and errors kept with timing", () => {
  let t = 0;
  const a = createActivity({ now: () => t });
  a.request("state.get", {}, { ok: true, ms: 5 });
  a.request("door.set", { wallId: "w1", state: "open" }, { ok: true, ms: 40 });
  t = 1000;
  a.request("state.get", {}, { ok: false, ms: 8000, code: "TIMEOUT", message: "Timed out" });
  assert.deepEqual(a.entries.map((x) => [x.kind, x.text]), [["action", "door.set wallId=w1 state=open"], ["error", "state.get: TIMEOUT Timed out"]]);
  assert.equal(a.errors, 1);
  assert.match(a.toText(), /error   state\.get: TIMEOUT Timed out \(8000 ms\)$/m);
});

test("capped at max entries, survives a reload through storage, clear empties it", async () => {
  const store = memStore();
  const a = createActivity({ max: 3, storage: store });
  for (let i = 0; i < 5; i++) a.push("app", `e${i}`);
  assert.deepEqual(a.entries.map((x) => x.text), ["e2", "e3", "e4"]);
  await new Promise((r) => setTimeout(r, 600));
  const b = createActivity({ max: 3, storage: store });
  assert.equal(b.entries.length, 3);
  let calls = 0; b.subscribe(() => calls++);
  b.clear();
  assert.equal(b.entries.length, 0);
  assert.equal(calls, 1);
});
