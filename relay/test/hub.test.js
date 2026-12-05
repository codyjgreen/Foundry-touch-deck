import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { WebSocketServer, WebSocket } from "ws";
import { createAuth } from "../src/auth.js";
import { createHub, LONG_ACTIONS } from "../src/hub.js";
import { DEFAULT_DECKS } from "../src/decks.js";

let server, url, auth;
let store = structuredClone(DEFAULT_DECKS);

before(async () => {
  auth = createAuth({ pin: "424242", bridgeSecret: "s3cret", sessionKey: "k", sessionDays: 1 });
  const hub = createHub({
    auth,
    decks: { load: () => store, save: (doc, rev) => { if (doc.tooBig) throw new Error("TOO_LARGE"); if (doc.rev !== rev) throw new Error("CONFLICT"); store = { ...doc, rev: rev + 1 }; return store; } },
    requestTimeoutMs: 300,
    isBridgeAddrOk: () => true,
    isDeckAddrOk: () => true,
    log: {},
  });
  server = http.createServer();
  new WebSocketServer({ server, path: "/ws" }).on("connection", hub.onConnection);
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  url = `ws://127.0.0.1:${server.address().port}/ws`;
});
after(() => server.close());

function connect() {
  const ws = new WebSocket(url);
  const queue = [];
  const waiters = [];
  ws.on("message", (raw) => {
    const m = JSON.parse(raw);
    const i = waiters.findIndex((w) => w.pred(m));
    if (i >= 0) waiters.splice(i, 1)[0].resolve(m); else queue.push(m);
  });
  const next = (pred = () => true) => new Promise((resolve, reject) => {
    const i = queue.findIndex(pred);
    if (i >= 0) return resolve(queue.splice(i, 1)[0]);
    const t = setTimeout(() => reject(new Error("timeout waiting for message")), 2000);
    waiters.push({ pred, resolve: (m) => { clearTimeout(t); resolve(m); } });
  });
  return new Promise((r) => ws.on("open", () => r({ ws, send: (m) => ws.send(JSON.stringify({ v: 1, ...m })), next })));
}

test("PIN login issues a verifiable session; wrong PIN rejected", () => {
  assert.equal(auth.login("0000", "1.1.1.1").ok, false);
  const r = auth.login("424242", "1.1.1.2", "iPad");
  assert.ok(r.ok);
  assert.equal(auth.verifySession(r.session).device, "iPad");
  assert.equal(auth.verifySession(r.session + "x"), null);
});

test("PIN brute force gets throttled", () => {
  for (let i = 0; i < 5; i++) auth.login("bad", "9.9.9.9");
  assert.equal(auth.login("424242", "9.9.9.9").error, "THROTTLED");
});

test("deck request round-trips through the bridge; events broadcast", async () => {
  const session = auth.login("424242", "1.2.3.4", "iPad").session;
  const deck = await connect();
  deck.send({ kind: "auth", role: "deck", session });
  const hello = await deck.next((m) => m.kind === "auth");
  assert.equal(hello.ok, true);
  assert.equal(hello.bridge.online, false);

  // Bridge offline -> immediate error
  deck.send({ kind: "req", id: 1, action: "combat.next" });
  assert.equal((await deck.next((m) => m.id === 1)).error.code, "BRIDGE_OFFLINE");

  const bridge = await connect();
  bridge.send({ kind: "auth", role: "bridge", secret: "s3cret", info: { user: "GM", world: "w", system: "dnd5e" } });
  assert.equal((await bridge.next((m) => m.kind === "auth")).ok, true);
  const st = await deck.next((m) => m.topic === "bridge.status");
  assert.equal(st.data.online, true);
  assert.equal(st.data.system, "dnd5e");

  deck.send({ kind: "req", id: 2, action: "door.set", params: { wallId: "abc", state: "open" } });
  const fwd = await bridge.next((m) => m.kind === "req");
  assert.equal(fwd.action, "door.set");
  assert.equal(fwd.from, "iPad");
  bridge.send({ kind: "res", id: fwd.id, ok: true, data: { state: "open" } });
  const res = await deck.next((m) => m.id === 2);
  assert.deepEqual(res.data, { state: "open" });

  bridge.send({ kind: "evt", topic: "token.selected", data: { name: "Goblin" } });
  assert.equal((await deck.next((m) => m.topic === "token.selected")).data.name, "Goblin");

  // Timeout when bridge never answers
  deck.send({ kind: "req", id: 3, action: "slow.thing" });
  assert.equal((await deck.next((m) => m.id === 3)).error.code, "TIMEOUT");
  await bridge.next((m) => m.kind === "req" && m.action === "slow.thing");

  // A long action (a sequence with waits) gets its own budget, well past the 300 ms base timeout.
  assert.ok(LONG_ACTIONS["sequence.run"] > 300);
  deck.send({ kind: "req", id: 30, action: "sequence.run", params: { steps: [] } });
  const longReq = await bridge.next((m) => m.kind === "req" && m.action === "sequence.run");
  await new Promise((r) => setTimeout(r, 700));
  bridge.send({ kind: "res", id: longReq.id, ok: true, data: { ok: true, completed: 2, total: 2 } });
  const longRes = await deck.next((m) => m.id === 30);
  assert.equal(longRes.ok, true, "not TIMEOUT");
  assert.equal(longRes.data.completed, 2);

  // Deck layout save with optimistic revision check
  deck.send({ kind: "req", id: 4, action: "deck.get" });
  const doc = (await deck.next((m) => m.id === 4)).data;
  deck.send({ kind: "req", id: 5, action: "deck.save", params: { doc: { ...doc, pages: [] } } });
  assert.equal((await deck.next((m) => m.id === 5)).data.rev, doc.rev + 1);
  deck.send({ kind: "req", id: 6, action: "deck.save", params: { doc } });
  assert.equal((await deck.next((m) => m.id === 6)).error.code, "CONFLICT");
  deck.send({ kind: "req", id: 7, action: "deck.save", params: { doc: { ...doc, tooBig: true } } });
  const big = (await deck.next((m) => m.id === 7)).error;
  assert.equal(big.code, "TOO_LARGE");
  assert.match(big.message, /too big to save/, "a sentence for the GM, not the code");

  bridge.ws.close();
  assert.equal((await deck.next((m) => m.topic === "bridge.status")).data.online, false);
  deck.ws.close();
});

test("bad bridge secret and bad session are rejected", async () => {
  const b = await connect();
  b.send({ kind: "auth", role: "bridge", secret: "nope" });
  assert.equal((await b.next()).error, "BAD_SECRET");
  const d = await connect();
  d.send({ kind: "auth", role: "deck", session: "forged.sig" });
  assert.equal((await d.next()).error, "BAD_SESSION");
});

test("pairing: bridge without secret is approved from a deck and receives the secret", async () => {
  const session = auth.login("424242", "5.5.5.5", "iPad").session;
  const deck = await connect();
  deck.send({ kind: "auth", role: "deck", session });
  await deck.next((m) => m.kind === "auth" && m.ok);
  const b = await connect();
  b.send({ kind: "auth", role: "bridge", pair: true, info: { user: "GM", world: "Academics" } });
  const pendingMsg = await b.next((m) => m.kind === "auth");
  assert.equal(pendingMsg.pending, true);
  const evt = await deck.next((m) => m.topic === "pair.updated" && m.data.length);
  assert.equal(evt.data[0].world, "Academics");
  deck.send({ kind: "req", id: 77, action: "relay.pairAnswer", params: { pairId: evt.data[0].pairId, allow: true } });
  assert.equal((await deck.next((m) => m.id === 77)).ok, true);
  const pair = await b.next((m) => m.kind === "pair");
  assert.equal(pair.secret, "s3cret");
  deck.ws.close(); b.ws.close();
});

test("relay.log: recent connection events for the debug report, without secrets", async () => {
  const session = auth.login("424242", "1.2.3.4", "Phone").session;
  const deck = await connect();
  deck.send({ kind: "auth", role: "deck", session });
  await deck.next((m) => m.kind === "auth");
  const bad = await connect();
  bad.send({ kind: "auth", role: "bridge", secret: "nope", info: {} });
  await bad.next((m) => m.kind === "auth");
  deck.send({ kind: "req", id: 77, action: "relay.log" });
  const r = await deck.next((m) => m.id === 77);
  assert.equal(r.ok, true);
  const text = r.data.events.map((e) => e.text).join("\n");
  assert.match(text, /deck connected: Phone/);
  assert.match(text, /wrong bridge secret/);
  assert.ok(!text.includes("nope") && !text.includes("s3cret") && !text.includes(session));
  assert.equal(typeof r.data.uptimeSec, "number");
  deck.ws?.close?.(); bad.ws?.close?.();
});
