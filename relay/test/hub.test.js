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

test("named connections: list, rename another screen, identify, sign out", async () => {
  const s1 = auth.login("424242", "1.1.2.1", "iPad").session;
  const s2 = auth.login("424242", "1.1.2.2", "Browser").session;
  const a = await connect();
  a.send({ kind: "auth", role: "deck", session: s1, info: { name: "  GM   iPad ", key: "tab-a", view: { tab: "token", page: "Combat", junk: "x" } } });
  const helloA = await a.next((m) => m.kind === "auth");
  assert.ok(helloA.clientId);
  assert.equal(helloA.clients.find((c) => c.id === helloA.clientId).name, "GM iPad");
  const b = await connect();
  b.send({ kind: "auth", role: "deck", session: s2 });
  const helloB = await b.next((m) => m.kind === "auth");
  assert.equal(helloB.clients.find((c) => c.id === helloB.clientId).name, "Browser", "falls back to the device kind");

  // A sees B arrive; B reports what it's showing.
  b.send({ kind: "req", id: 1, action: "relay.clientState", params: { view: { tab: "party", profile: "p1", profileName: "Laptop" } } });
  await b.next((m) => m.kind === "res" && m.id === 1);
  const upd = await a.next((m) => m.topic === "clients.updated" && m.data.some((c) => c.view?.tab === "party"));
  const bRow = upd.data.find((c) => c.id === helloB.clientId);
  assert.equal(bRow.view.profileName, "Laptop");
  assert.equal(upd.data.find((c) => c.id === helloA.clientId).view.junk, undefined, "unknown view keys dropped");

  // Only the GM screen may change other screens; claiming it takes the PIN again. No IPs in the list.
  assert.equal(upd.data.some((c) => "ip" in c), false, "IP addresses are not shared");
  b.send({ kind: "req", id: 20, action: "relay.clientSignOut", params: { clientId: helloA.clientId } });
  assert.equal((await b.next((m) => m.kind === "res" && m.id === 20)).error.code, "NOT_GM");
  a.send({ kind: "req", id: 21, action: "relay.clientSet", params: { clientId: helloB.clientId, name: "Nope" } });
  assert.equal((await a.next((m) => m.kind === "res" && m.id === 21)).error.code, "NOT_GM");
  a.send({ kind: "req", id: 22, action: "relay.claimGm", params: { pin: "000000" } });
  assert.equal((await a.next((m) => m.kind === "res" && m.id === 22)).error.code, "BAD_PIN");
  a.send({ kind: "req", id: 23, action: "relay.claimGm", params: { pin: "424242" } });
  assert.equal((await a.next((m) => m.kind === "res" && m.id === 23)).ok, true);
  const gmList = await a.next((m) => m.topic === "clients.updated" && m.data.some((c) => c.id === helloA.clientId && c.gm));
  assert.equal(gmList.data.find((c) => c.id === helloB.clientId).gm, false);

  // A renames B and gives it a profile: B is told, everyone sees the new name.
  a.send({ kind: "req", id: 2, action: "relay.clientSet", params: { clientId: helloB.clientId, name: "Player TV", profile: "p2" } });
  const set = await b.next((m) => m.topic === "client.set");
  assert.deepEqual({ name: set.data.name, profile: set.data.profile, by: set.data.by }, { name: "Player TV", profile: "p2", by: "GM iPad" });
  assert.equal((await a.next((m) => m.kind === "res" && m.id === 2)).ok, true);
  a.send({ kind: "req", id: 3, action: "relay.clientSet", params: { clientId: helloB.clientId, name: "   " } });
  assert.equal((await a.next((m) => m.kind === "res" && m.id === 3)).error.code, "BAD_NAME");

  a.send({ kind: "req", id: 4, action: "relay.clientIdentify", params: { clientId: helloB.clientId } });
  assert.equal((await b.next((m) => m.topic === "client.identify")).data.name, "Player TV");

  a.send({ kind: "req", id: 5, action: "relay.clientSignOut", params: { clientId: helloA.clientId } });
  assert.equal((await a.next((m) => m.kind === "res" && m.id === 5)).error.code, "SELF");
  const closed = new Promise((r) => b.ws.on("close", (code) => r(code)));
  a.send({ kind: "req", id: 6, action: "relay.clientSignOut", params: { clientId: helloB.clientId } });
  assert.equal((await b.next((m) => m.topic === "client.signout")).data.by, "GM iPad");
  assert.equal(await closed, 4003);
  const gone = await a.next((m) => m.topic === "clients.updated" && !m.data.some((c) => c.id === helloB.clientId));
  assert.equal(gone.data.length >= 1, true);
  a.send({ kind: "req", id: 7, action: "relay.clientIdentify", params: { clientId: helloB.clientId } });
  assert.equal((await a.next((m) => m.kind === "res" && m.id === 7)).error.code, "NOT_FOUND");

  // The signed-out session is revoked: reconnecting with it is refused.
  assert.equal(auth.verifySession(s2), null, "signed-out token no longer verifies");
  assert.ok(auth.verifySession(s1), "other screens keep their sign-in");
  const c = await connect();
  c.send({ kind: "auth", role: "deck", session: s2 });
  assert.equal((await c.next((m) => m.kind === "auth")).error, "BAD_SESSION");

  // Malformed params (null) get an answer instead of crashing the relay.
  a.send({ kind: "req", id: 30, action: "relay.clientState", params: null });
  assert.equal((await a.next((m) => m.kind === "res" && m.id === 30)).ok, true);
  a.send({ kind: "req", id: 31, action: "relay.claimGm", params: null });
  assert.equal((await a.next((m) => m.kind === "res" && m.id === 31)).error.code, "BAD_PIN");

  // Clearing your own name goes back to the device kind (sign-out-self is tested at the end).
  a.send({ kind: "req", id: 8, action: "relay.clientState", params: { name: "" } });
  await a.next((m) => m.kind === "res" && m.id === 8);
  const cleared = await a.next((m) => m.topic === "clients.updated" && m.data.some((x) => x.id === helloA.clientId && x.name === "iPad"));
  assert.ok(cleared);

  // A screen can sign itself out: its session no longer works.
  const s3 = auth.login("424242", "1.1.2.3", "Phone").session;
  const d = await connect();
  d.send({ kind: "auth", role: "deck", session: s3 });
  await d.next((m) => m.kind === "auth");
  d.send({ kind: "req", id: 40, action: "relay.signOutSelf" });
  assert.equal((await d.next((m) => m.kind === "res" && m.id === 40)).ok, true);
  assert.equal(auth.verifySession(s3), null);
  // A second tab on that sign-in is cut off at once: its next command is refused, not run.
  const s4 = auth.login("424242", "1.1.2.4", "Phone").session;
  const e1 = await connect(), e2 = await connect();
  e1.send({ kind: "auth", role: "deck", session: s4 }); await e1.next((m) => m.kind === "auth");
  e2.send({ kind: "auth", role: "deck", session: s4 }); await e2.next((m) => m.kind === "auth");
  e1.send({ kind: "req", id: 41, action: "relay.signOutSelf" });
  await e1.next((m) => m.kind === "res" && m.id === 41);
  e2.send({ kind: "req", id: 42, action: "deck.get" });
  assert.equal((await e2.next((m) => m.kind === "res" && m.id === 42)).error.code, "SIGNED_OUT");
  // Two sign-ins at once from same-named devices still get different tokens.
  assert.notEqual(auth.login("424242", "1.1.2.5", "Phone").session, auth.login("424242", "1.1.2.5", "Phone").session);
  // A flood of requests from one screen is answered with RATE_LIMITED instead of being run.
  for (let i = 0; i < 70; i++) a.send({ kind: "req", id: 1000 + i, action: "deck.get" });
  assert.equal((await a.next((m) => m.kind === "res" && m.id >= 1000 && !m.ok)).error.code, "RATE_LIMITED");
  a.ws.close();
});

test("requests lost with a dropped bridge free their slot (no phantom BUSY)", async () => {
  const hub2 = createHub({
    auth, decks: { load: () => store, save: () => store }, requestTimeoutMs: 5000,
    isBridgeAddrOk: () => true, isDeckAddrOk: () => true, log: {}, limits: { pendingPerClient: 2 },
  });
  const srv = http.createServer();
  new WebSocketServer({ server: srv, path: "/ws" }).on("connection", hub2.onConnection);
  await new Promise((r) => srv.listen(0, "127.0.0.1", r));
  const url2 = `ws://127.0.0.1:${srv.address().port}/ws`;
  const open = () => { const prev = url; url = url2; const p = connect(); url = prev; return p; };
  const session = auth.login("424242", "1.2.3.9", "iPad").session;
  const deck = await open();
  deck.send({ kind: "auth", role: "deck", session });
  assert.equal((await deck.next((m) => m.kind === "auth")).ok, true);
  // More dropped requests than the per-screen limit: each must be released when its bridge goes.
  for (let i = 0; i < 3; i++) {
    const bridge = await open();
    bridge.send({ kind: "auth", role: "bridge", secret: "s3cret", info: { user: "GM", world: "w", system: "dnd5e" } });
    assert.equal((await bridge.next((m) => m.kind === "auth")).ok, true);
    await deck.next((m) => m.topic === "bridge.status" && m.data.online);
    deck.send({ kind: "req", id: 500 + i, action: "combat.next" });
    await bridge.next((m) => m.kind === "req");
    bridge.ws.close();
    assert.equal((await deck.next((m) => m.id === 500 + i)).error.code, "BRIDGE_LOST");
  }
  deck.ws.close();
  srv.close();
});

test("once a GM screen is set, only it can delete effects, place monsters or reset the recap", async () => {
  const { GM_ONLY_ACTIONS } = await import("../src/hub.js");
  for (const a of ["effect.remove", "encounter.place", "session.reset"]) assert.ok(GM_ONLY_ACTIONS.has(a), a);
  assert.ok(!GM_ONLY_ACTIONS.has("encounter.search") && !GM_ONLY_ACTIONS.has("session.recap"), "reading is fine");
});

test("a tap that spent longer on the network than the deck waits for it is dropped, not done late", async () => {
  const { tapAge } = await import("../src/hub.js");
  const client = { minLag: Infinity };
  const base = performance.now() - 50_000; // the deck's clock has its own zero
  assert.equal(tapAge(client, { sentAt: base, ttl: 10_000 }), 0, "first message sets 'no delay'");
  assert.equal(tapAge(client, { action: "x" }), null, "old decks without stamps are never dropped");
  const late = tapAge(client, { sentAt: base + 1000 - 12_000, ttl: 10_000 }); // sent 12 s before it should have arrived
  assert.ok(late > 9_500, `late by ${late} ms`);
});

test("the 'no delay' baseline re-learns after a clock jump instead of aging every later tap", async () => {
  const { tapAge, noteLag } = await import("../src/hub.js");
  const client = { minLag: Infinity };
  const deck = () => performance.now() - 50_000; // the deck's monotonic clock
  noteLag(client, deck());
  assert.ok(tapAge(client, { sentAt: deck(), ttl: 10_000 }) < 500);
  // The deck's clock stood still for 20 s (iPad asleep): its stamps now look 20 s old.
  const slept = () => deck() - 20_000;
  assert.ok(tapAge(client, { sentAt: slept(), ttl: 10_000 }) > 19_000, "before the deck says it woke up");
  noteLag(client, slept(), true); // the wake-up ping
  assert.ok(tapAge(client, { sentAt: slept(), ttl: 10_000 }) < 500, "fresh taps pass again");
  // Without a wake-up ping, ten ordinary pings (~30 s) re-learn it too.
  const later = () => deck() - 40_000;
  for (let i = 0; i < 10; i++) noteLag(client, later());
  assert.ok(tapAge(client, { sentAt: later(), ttl: 10_000 }) < 500);
});

test("each Foundry world has its own deck layout: switching worlds swaps it on every screen", async () => {
  const fs = await import("node:fs");
  const os = await import("node:os");
  const path = await import("node:path");
  const { createDeckStore } = await import("../src/decks.js");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ftd-hubworlds-"));
  const hub3 = createHub({ auth, decks: createDeckStore(dir), requestTimeoutMs: 5000, isBridgeAddrOk: () => true, isDeckAddrOk: () => true, log: {} });
  const srv = http.createServer();
  new WebSocketServer({ server: srv, path: "/ws" }).on("connection", hub3.onConnection);
  await new Promise((r) => srv.listen(0, "127.0.0.1", r));
  const url3 = `ws://127.0.0.1:${srv.address().port}/ws`;
  const open = () => { const prev = url; url = url3; const p = connect(); url = prev; return p; };
  const deck = await open();
  deck.send({ kind: "auth", role: "deck", session: auth.login("424242", "1.2.3.10", "iPad").session });
  assert.equal((await deck.next((m) => m.kind === "auth")).ok, true);
  const join = async (worldId, world) => {
    const b = await open();
    b.send({ kind: "auth", role: "bridge", secret: "s3cret", info: { user: "GM", world, worldId, system: "pf2e" } });
    assert.equal((await b.next((m) => m.kind === "auth")).ok, true);
    return b;
  };
  let id = 900;
  const req = async (action, params) => { const n = ++id; deck.send({ kind: "req", id: n, action, params }); return deck.next((m) => m.id === n); };

  const a = await join("academics", "Academics");
  const docA = (await deck.next((m) => m.topic === "deck.updated")).data;
  assert.equal(docA.world, "academics");
  const savedA = (await req("deck.save", { doc: { ...docA, pages: [{ id: "a", name: "Academics page", buttons: [] }] } })).data;
  a.ws.close();

  // Another world: its own (starter) layout, and the old world's layout can't be saved over it.
  const k = await join("kingmaker", "Kingmaker");
  const docK = (await deck.next((m) => m.topic === "deck.updated")).data;
  assert.equal(docK.world, "kingmaker");
  assert.equal(docK.worldTitle, "Kingmaker");
  assert.ok(!docK.pages.some((p) => p.name === "Academics page"));
  const stale = await req("deck.save", { doc: { ...savedA, rev: docK.rev } });
  assert.equal(stale.error.code, "WORLD_CHANGED");
  assert.equal((await req("deck.get")).data.world, "kingmaker");
  const worlds = (await req("deck.worlds")).data;
  assert.deepEqual(worlds.worlds.map((w) => [w.world, w.title, w.pages]), [["academics", "Academics", 1]]);
  assert.equal((await req("deck.peek", { world: "academics" })).data.pages[0].name, "Academics page");
  assert.equal((await req("deck.peek", { world: "nope" })).error.code, "NOT_FOUND");
  k.ws.close();

  // Back to the first world: its layout returns as it was.
  const a2 = await join("academics", "Academics");
  assert.equal((await deck.next((m) => m.topic === "deck.updated")).data.pages[0].name, "Academics page");
  // The same world reconnecting doesn't resend the layout.
  a2.ws.close();
  const a3 = await join("academics", "Academics");
  await deck.next((m) => m.topic === "bridge.status" && m.data.online);
  assert.equal((await req("deck.get")).data.world, "academics");
  // A restarted relay shows the last world's layout before Foundry is back.
  assert.equal(createDeckStore(dir).current().world, "academics");
  a3.ws.close();
  deck.ws.close();
  srv.close();
});
