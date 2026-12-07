// End-to-end: real relay hub <-> real module code (fake Foundry globals) <-> simulated deck.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { createRequire } from "node:module";
import { install, Hooks } from "./fake-foundry.mjs";
const omitChanged = ({ changed, ...rest }) => rest; // actor.condition also lists what Undo would flip back

const require = createRequire(new URL("../relay/package.json", import.meta.url));
const { WebSocketServer, WebSocket } = require("ws");
const { createAuth } = await import("../relay/src/auth.js");
const { createHub } = await import("../relay/src/hub.js");
const { DEFAULT_DECKS } = await import("../relay/src/decks.js");

const fake = install();
let server, deck, msgs = [];

function waitFor(pred, ms = 2000) {
  return new Promise((resolve, reject) => {
    const t0 = Date.now();
    const tick = () => {
      const i = msgs.findIndex(pred);
      if (i >= 0) return resolve(msgs.splice(i, 1)[0]);
      if (Date.now() - t0 > ms) return reject(new Error("timeout"));
      setTimeout(tick, 10);
    };
    tick();
  });
}
let reqId = 0;
async function call(action, params = {}) {
  const id = ++reqId;
  deck.send(JSON.stringify({ v: 1, kind: "req", id, action, params }));
  const res = await waitFor((m) => m.kind === "res" && m.id === id);
  if (!res.ok) throw Object.assign(new Error(res.error.message), { code: res.error.code });
  return res.data;
}

before(async () => {
  const auth = createAuth({ pin: "1111", bridgeSecret: "bridge-secret", sessionKey: "k", sessionDays: 1 });
  let store = structuredClone(DEFAULT_DECKS);
  const hub = createHub({ auth, decks: { load: () => store, save: (d) => (store = d) }, isBridgeAddrOk: () => true, isDeckAddrOk: () => true, log: {}, limits: { reqPerWindow: 1e9 } }); // the tests fire requests back to back
  server = http.createServer();
  new WebSocketServer({ server, path: "/ws" }).on("connection", hub.onConnection);
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const port = server.address().port;

  // Boot the module the way Foundry would.
  await import("../module/scripts/main.js");
  Hooks.callAll("init");
  fake.settings.set("relayUrl", `ws://127.0.0.1:${port}/ws`);
  fake.settings.set("secret", "bridge-secret");
  Hooks.callAll("ready");

  deck = new WebSocket(`ws://127.0.0.1:${port}/ws`);
  deck.on("message", (raw) => msgs.push(JSON.parse(raw)));
  await new Promise((r) => deck.on("open", r));
  deck.send(JSON.stringify({ v: 1, kind: "auth", role: "deck", session: auth.login("1111", "x", "test").session }));
  await waitFor((m) => m.kind === "auth" && m.ok);
  // Bridge may connect before or after the deck; wait until it's online.
  for (let i = 0; i < 100; i++) {
    const info = await call("relay.info");
    if (info.bridge.online) break;
    await new Promise((r) => setTimeout(r, 20));
  }
});

after(() => {
  globalThis.game.modules.get("foundry-touch-deck").api.bridge.stop();
  deck.close();
  server.close();
});

test("state.get returns a complete snapshot", async () => {
  const s = await call("state.get");
  assert.equal(s.world.title, "Test World");
  assert.equal(s.scene.name, "Goblin Cave");
  assert.equal(s.scene.darkness, 0.2);
  assert.equal(s.doors.length, 2, "plain walls are not doors");
  assert.deepEqual(s.doors.map((d) => d.label).sort(), ["Front Gate", "Secret door · Throne Room"], "tag label, else nearest map note");
  assert.equal(s.lights.find((l) => l.id === "l3").label, "Light · NW", "no tag/note nearby -> compass area");
  assert.equal(s.tokens[0].name, "Goblin Boss");
  assert.deepEqual(s.selPos, [{ x: 150, y: 150 }], "deck computes distances from selected positions");
  assert.equal(s.scene.gridSize, 100);
  assert.equal(s.doors.find((d) => d.id === "w2").type, "secret");
  assert.deepEqual(s.lightGroups.map((g) => [g.kind, g.name, g.on]), [["tag", "Alarm", false], ["tag", "Torchlight", "mixed"], ["area", "Throne Room", false]]);
  assert.equal(s.tiles[0].label, "Spike Trap");
  assert.equal(s.regions[0].behaviors[0].name, "Teleport");
  const t = s.selected[0];
  assert.equal(t.name, "Goblin Boss");
  assert.deepEqual(t.hp, { value: 21, max: 21, temp: 0, path: "system.attributes.hp" });
  assert.equal(t.ac, 17);
  assert.equal(t.subtitle, "CR 1 · Humanoid");
  assert.deepEqual(t.conditions, [{ id: "prone", label: "Prone" }, { id: "bloodied", label: "Bloodied" }], "named by the effect that applies it");
  assert.equal(t.checks.skills.find((k) => k.key === "ste").mod, 6);
  assert.ok(t.img.startsWith("https://foundry.example.com/"), "asset paths are absolute");
  assert.equal(s.capabilities.matt, true);
});

test("door.set updates the wall and pushes a doors patch", async () => {
  msgs = msgs.filter((m) => m.kind !== "evt");
  assert.deepEqual(await call("door.set", { wallId: "w1", state: "locked" }), { state: "locked" });
  assert.equal(fake.scene.walls.get("w1").ds, 2);
  const evt = await waitFor((m) => m.topic === "state.patch" && m.data.doors);
  assert.equal(evt.data.doors.find((d) => d.id === "w1").state, "locked");
  await assert.rejects(call("door.set", { wallId: "w1", state: "ajar" }), /open, closed or locked/);
  await call("door.reveal", { wallId: "w2" });
  assert.equal(fake.scene.walls.get("w2").door, 1);
});

test("updates are item-level diffs, and no-ops send nothing", async () => {
  await call("state.get"); // establishes the baseline
  msgs = msgs.filter((m) => m.kind !== "evt");
  await call("light.toggle", { lightId: "l3" });
  const d = await waitFor((m) => m.topic === "state.diff" && m.data.lights);
  assert.equal(d.data.lights.upsert.length, 1, "only the toggled light is sent");
  assert.equal(d.data.lights.upsert[0].id, "l3");
  await call("light.toggle", { lightId: "l3" }); // restore
  await waitFor((m) => m.topic === "state.diff" && m.data.lights);
  // A hook firing without any real change must not produce traffic.
  msgs = msgs.filter((m) => m.kind !== "evt");
  Hooks.callAll("updateAmbientLight", fake.scene.lights.get("l3"), {}, {}, "gm");
  await new Promise((r) => setTimeout(r, 200));
  assert.equal(msgs.filter((m) => m.kind === "evt").length, 0);
});

test("light groups toggle as a unit", async () => {
  // Torchlight is mixed (one on) -> toggle turns all off.
  assert.deepEqual(await call("light.group", { group: "torchlight", on: "toggle" }), { on: false, count: 2 });
  assert.equal(fake.scene.lights.get("l1").hidden, true);
  const r = await call("light.group", { group: "Torchlight", on: "toggle" });
  assert.equal(r.on, true);
  assert.deepEqual(await call("light.group", { group: "Throne Room", kind: "area", on: "toggle" }), { on: true, count: 1 }, "area group from map note");
  assert.equal(fake.scene.lights.get("l4").hidden, false);
  await call("light.all", { on: false });
  assert.ok(fake.scene.lights.contents.every((l) => l.hidden));
  await call("scene.darkness", { value: 1.7 });
  assert.equal(fake.scene.environment.darknessLevel, 1, "clamped");
});

test("rolls pass advantage + v14 message mode to dnd5e", async () => {
  await call("roll.check", { tokenId: "tok1", kind: "skill", key: "ste", mode: "adv", rollMode: "blind" });
  const r = fake.rolls.at(-1);
  assert.equal(r.fn, "rollSkill");
  assert.deepEqual(r.config, { advantage: true, disadvantage: false, skill: "ste" });
  assert.deepEqual(r.dialog, { configure: false });
  assert.equal(r.message.rollMode, "blind");
  await call("roll.formula", { formula: "2d6+1", rollMode: "gm" });
  assert.deepEqual(fake.rolls.at(-1).opts, { messageMode: "gm" });
  await assert.rejects(call("roll.formula", { formula: "alert(1)" }), /Invalid formula/);
});

test("HP adjust, statblock, tiles, regions, macros, audio, journals", async () => {
  const hp = await call("actor.hp", { tokenId: "tok1", delta: -5 });
  assert.equal(hp.value, 16);
  const patch = await waitFor((m) => m.topic === "state.patch" && m.data.selected);
  assert.equal(patch.data.selected[0].hp.value, 16);

  const sb = await call("actor.statblock", { tokenId: "tok1" });
  assert.equal(sb.stats[0].value, 17);
  assert.match(sb.sections[0].html, /Damage Resistances<\/strong> Fire/);
  assert.match(sb.sections.at(-1).html, /inline-roll/);

  await call("tile.trigger", { tileId: "t1" });
  assert.equal(fake.tileTriggers[0].method, "trigger");

  assert.deepEqual(await call("region.behavior", { regionId: "r1", behaviorId: "b1", disabled: "toggle" }), { disabled: true });

  const m = await call("macro.execute", { name: "Boom", args: { power: 3 } });
  assert.equal(m.result, 42);
  assert.equal(fake.macroRuns[0].power, 3);
  assert.equal(fake.macroRuns[0].token.id, "tok1");

  assert.deepEqual(await call("audio.playlist", { name: "Battle", play: "toggle" }), { playing: true });

  const found = await call("journal.search", { query: "smoke" });
  assert.equal(found[0].name, "Chapter 1");
  assert.equal(found[0].pages[0].name, "Arrival");
  const page = await call("journal.page", { uuid: "JournalEntry.j1" });
  assert.equal(page.name, "Arrival");
  assert.match(page.html, /smoke/);
  await call("journal.show", { uuid: page.uuid });
  assert.equal(fake.shown[0].force, true);

  await assert.rejects(call("nope.nothing"), (e) => e.code === "UNKNOWN_ACTION");
});

test("party: PCs with passives, off-scene HP, secret group rolls", async () => {
  const s = await call("state.get");
  const sera = s.party.find((p) => p.id === "pc1");
  assert.ok(sera, "player's assigned character is in the party");
  assert.equal(sera.player, "Alex");
  assert.equal(sera.online, true);
  assert.deepEqual(sera.hp, [30, 38, 0]);
  assert.equal(sera.dc, 15);
  assert.deepEqual(sera.passives.map((x) => x.value), [15, 13, 11]);
  assert.equal(sera.concentrating, true);
  assert.equal(sera.tokenId, null, "not on the viewed scene");

  const hp = await call("actor.hp", { actorId: "pc1", delta: -7 });
  assert.equal(fake.pc.system.attributes.hp.value, 23);
  const upd = await waitFor((m) => (m.topic === "state.diff" || m.topic === "state.patch") && m.data.party);
  const pushed = upd.data.party.upsert ?? upd.data.party; // tiny lists go as a patch, big ones as a diff
  assert.deepEqual(pushed.find((p) => p.id === "pc1").hp, [23, 38, 0], "party HP pushed live");
  await call("actor.hp", { actorId: "pc1", delta: 7 });

  const r = await call("party.roll", { kind: "skill", key: "prc", rollMode: "blind" });
  assert.deepEqual(r.results, [{ actorId: "pc1", name: "Seraphine", total: 18 }]);
  const roll = fake.rolls.findLast((x) => x.actor === "pc1");
  assert.equal(roll.config.skill, "prc");
  assert.equal(roll.message.rollMode, "blind", "v14 blind mode: players see nothing");
});

test("gm controls: pause toggle and roll tables", async () => {
  let s = await call("state.get");
  assert.equal(s.gm.paused, false);
  assert.deepEqual(s.gm.tables.map((t) => t.name), ["Wild Magic"]);
  const p = await call("game.pause", { paused: "toggle" });
  assert.equal(p.paused, true);
  assert.deepEqual(game.lastPauseOpts, { broadcast: true });
  const evt = await waitFor((m) => m.topic === "state.patch" && m.data.gm);
  assert.equal(evt.data.gm.paused, true);
  await call("game.pause", { paused: false });

  const t = await call("table.roll", { tableId: "rt1", rollMode: "gm" });
  assert.deepEqual(t, { table: "Wild Magic", total: 42, results: ["You turn blue"] });
});

test("Roll NPC initiative never rolls player characters, even un-owned ones", async () => {
  const r = await call("combat.rollNPC");
  assert.deepEqual(game.combat.rolledIds, ["c5"], "only the NPC without initiative");
  assert.equal(r.rolled, 1);
  const s = await call("state.get");
  assert.equal(s.combat.combatants.find((c) => c.name === "Goblin Boss").isNPC, true);
});

test("targets: target, untarget, clear, and the targets slice is pushed", async () => {
  await call("state.get");
  msgs = msgs.filter((m) => m.kind !== "evt");
  assert.deepEqual(await call("token.target", { tokenId: "tok1" }), { targeted: true });
  const evt = await waitFor((m) => m.topic === "state.patch" && m.data.targets);
  assert.deepEqual(evt.data.targets.map((t) => t.id), ["tok1"]);
  assert.deepEqual(await call("token.target", { tokenId: "tok1" }), { targeted: false }, "second tap untargets");
  await call("token.target", { tokenId: "tok1", on: true });
  await call("token.untargetAll");
  assert.equal(game.user.targets.size, 0);
  await assert.rejects(call("token.target", { tokenId: "nope" }), /not on the viewed scene/);
});

test("hide/show a token", async () => {
  assert.deepEqual(await call("token.hide", { tokenId: "tok1" }), { hidden: true });
  assert.equal(fake.token.document.hidden, true);
  assert.deepEqual(await call("token.hide", { tokenId: "tok1", hidden: false }), { hidden: false });
});

test("conditions: core statuses, catalog and applied keys", async () => {
  const s = await call("state.get");
  assert.deepEqual(s.statuses.map((x) => [x.id, x.kind]), [["prone", "status"], ["dead", "status"]], "no DFReds entries while it is off");
  assert.ok(s.selected[0].applied.includes("prone"));
  assert.deepEqual(await call("actor.condition", { tokenId: "tok1", statusId: "prone" }), { statusId: "prone", on: false, changed: [{ tokenId: "tok1" }] }, "changed: what Undo flips back");
  assert.equal(fake.tokenActor.statuses.has("prone"), false);
  assert.deepEqual(omitChanged(await call("actor.condition", { tokenId: "tok1", statusId: "prone", on: true })), { statusId: "prone", on: true });
  await assert.rejects(call("actor.condition", { tokenId: "tok1", statusId: "flying-pig" }), /Unknown condition/);
  await assert.rejects(call("actor.condition", { tokenId: "tok1", statusId: "dfreds:Bless" }), /not active/);
});

test("conditions through DFReds Convenient Effects when it is active", async () => {
  fake.dfreds.active = true;
  try {
    const s = await call("state.get");
    assert.equal(s.capabilities.dfreds, true);
    assert.deepEqual(s.statuses.map((x) => x.id), ["prone", "dead", "dfreds:Bless"], "core Prone wins over the DFReds copy");
    assert.deepEqual(omitChanged(await call("actor.condition", { tokenId: "tok1", statusId: "dfreds:Bless" })), { statusId: "dfreds:Bless", on: true });
    assert.deepEqual(omitChanged(await call("actor.condition", { tokenId: "tok1", statusId: "dfreds:Bless" })), { statusId: "dfreds:Bless", on: false });
    assert.deepEqual(fake.dfredsCalls.map((c) => [c.fn, c.effectName, c.uuid]), [["add", "Bless", "Actor.actor1"], ["remove", "Bless", "Actor.actor1"]]);
  } finally { fake.dfreds.active = false; }
});

test("combat: add, roll, set, defeated, remove, reset", async () => {
  const c = fake.combat;
  assert.deepEqual(await call("combat.add"), { id: "cmb1", added: 0 }, "selected token is already in combat");
  await call("combat.add", { tokenIds: ["tok1"] });
  assert.deepEqual(fake.created, []);
  const r = await call("combat.rollAll");
  assert.equal(r.rolled, 2, "everyone without initiative, PCs included");
  assert.deepEqual(c.rolledIds, ["c4", "c5"]);
  await call("combat.roll", { combatantId: "c1" });
  assert.deepEqual(c.rolledIds, ["c1"]);
  assert.deepEqual(await call("combat.setInit", { combatantId: "c2", value: "21" }), { initiative: 21 });
  await assert.rejects(call("combat.setInit", { combatantId: "c2", value: "abc" }), /number/);
  assert.deepEqual(await call("combat.defeated", { combatantId: "c1" }), { defeated: true });
  assert.equal(fake.tokenActor.statuses.has("dead"), true, "defeated also sets the dead status, like Foundry's tracker");
  await call("combat.defeated", { combatantId: "c1", defeated: false });
  assert.equal(fake.tokenActor.statuses.has("dead"), false);
  await call("combat.reset");
  assert.equal(c.resetCount, 1);
  await call("combat.remove", { combatantId: "c3" });
  assert.equal(c.combatants.has("c3"), false);
  await assert.rejects(call("combat.remove", { combatantId: "zzz" }), /not found/);
});

test("Foundry hotbar: assigned slots with macro names, missing macros skipped", async () => {
  const s = await call("state.get");
  assert.deepEqual(s.hotbar.map((h) => [h.slot, h.id, h.name]), [[1, "m1", "Boom"]]);
  assert.ok(s.hotbar[0].img.startsWith("https://foundry.example.com/"));
});

test("attack from the deck: hit/miss vs targets, then apply typed damage to the targets", async () => {
  game.user.targets.clear();
  const hp = fake.tokenActor.system.attributes.hp;
  hp.value = 21;
  await call("token.target", { tokenId: "tok1", on: true, releaseOthers: true });
  const atk = await call("roll.attack", { tokenId: "tok1", attackId: "w1:a1", part: "attack" });
  assert.equal(atk.kind, "attack");
  assert.equal(atk.total, 18);
  assert.deepEqual(atk.vs, [{ tokenId: "tok1", name: "Goblin Boss", ac: 17, hit: true }], "18 beats AC 17");
  const dmg = await call("roll.attack", { tokenId: "tok1", attackId: "w1:a1", part: "damage" });
  assert.equal(dmg.kind, "damage");
  assert.deepEqual(dmg.parts, [{ total: 7, type: "slashing", properties: ["mgc"] }]);
  const r = await call("targets.damage", { parts: dmg.parts, multiplier: 0.5 });
  assert.equal(r.total, 3);
  assert.equal(hp.value, 18, "half of 7, rounded down");
  const last = fake.tokenActor.damageCalls.at(-1);
  assert.equal(last.amt[0].type, "slashing", "damage type passed through so resistances apply");
  assert.ok(last.amt[0].properties.has("mgc"));
  assert.equal(last.options.multiplier, 0.5);
  await call("targets.damage", { amount: 5, heal: true });
  assert.equal(hp.value, 21, "healing is capped at max");
  game.user.targets.clear();
  await assert.rejects(call("targets.damage", { amount: 5 }), /Target a token first/);
  await assert.rejects(call("targets.damage", { tokenIds: ["tok1"], amount: 5, multiplier: 9 }), /multiplier/);
});

test("roll feed: chat slice is plain data, newest first, with kinds and damage parts", async () => {
  const s = await call("state.get");
  const byId = Object.fromEntries(s.chat.map((m) => [m.id, m]));
  assert.equal(byId.cm1.kind, "attack");
  assert.equal(byId.cm1.flavor, "Scimitar - Attack Roll", "flavor HTML stripped");
  assert.equal(byId.cm1.rolls[0].total, 18);
  assert.equal(byId.cm2.kind, "damage");
  assert.deepEqual(byId.cm2.rolls[0], { formula: "1d6 + 2", total: 7, type: "slashing", properties: ["mgc"], crit: false, fumble: false, damage: true });
  assert.deepEqual(byId.cm2.whisper, ["Gamemaster"]);
  assert.equal(byId.cm2.blind, true);
  assert.equal(byId.cm3.kind, "chat");
  assert.ok(!/[<>]/.test(byId.cm3.text), "chat text never carries HTML");
  const ids = s.chat.map((m) => m.id);
  assert.ok(ids.indexOf("cm3") < ids.indexOf("cm1"), "newest first");
});

test("dice tray roll returns its total and pushes the new message to the feed", async () => {
  await call("state.get");
  msgs = msgs.filter((m) => m.kind !== "evt");
  const r = await call("roll.formula", { formula: "2d20kh + 3", flavor: "Tray", rollMode: "gm" });
  assert.deepEqual(r, { ok: true, formula: "2d20kh + 3", total: 4 });
  const evt = await waitFor((m) => m.topic === "state.patch" && m.data.chat);
  assert.equal(evt.data.chat[0].flavor, "Tray");
  assert.equal(evt.data.chat[0].kind, "roll");
});

test("item.describe: description popup with quick facts and tappable inline rolls", async () => {
  const d = await call("item.describe", { tokenId: "tok1", itemId: "w1:a1" });
  assert.equal(d.name, "Scimitar");
  assert.match(d.html, /inline-roll/, "inline rolls are enriched so they can be tapped");
  const facts = Object.fromEntries(d.facts.map((f) => [f.label, f.value]));
  assert.equal(facts["To hit"], "+4");
  assert.equal(facts.Damage, "1d6 + 2");
  assert.equal(facts.Range, "5 ft");
  assert.ok(!("Uses" in facts), "empty facts are dropped");
  await assert.rejects(call("item.describe", { tokenId: "tok1", itemId: "nope" }), /not found/);
});

test("modules off: capabilities false, actions refuse cleanly", async () => {
  const s = await call("state.get");
  for (const k of ["fxmaster", "itempiles", "breaktime", "sequencer", "tokenbar"]) assert.equal(s.capabilities[k], false, k);
  assert.equal(s.gm.onBreak, false);
  assert.equal(s.selected[0].pile, null);
  await assert.rejects(call("weather.list"), /FXMaster is not active/);
  await assert.rejects(call("fx.search", { query: "fire" }), /Sequencer is not active/);
  await assert.rejects(call("pile.create", { tokenIds: ["tok1"] }), /Item Piles is not active/);
  await assert.rejects(call("break.start"), /Break Time is not active/);
});

test("FXMaster weather: list, toggle, clear", async () => {
  fake.mods.fxmaster.active = true;
  try {
    assert.equal((await call("state.get")).capabilities.fxmaster, true);
    const w = await call("weather.list");
    assert.deepEqual(w.presets, [{ name: "rain", label: "Rain" }, { name: "fog", label: "Fog" }, { name: "heat-wave", label: "Heat Wave" }]);
    assert.deepEqual(w.active, []);
    assert.deepEqual((await call("weather.toggle", { name: "rain" })).active, ["rain"]);
    assert.deepEqual((await call("weather.toggle", { name: "fog" })).active, ["rain", "fog"]);
    assert.deepEqual((await call("weather.stop")).active, []);
    await assert.rejects(call("weather.toggle", {}), /name/);
  } finally { fake.mods.fxmaster.active = false; }
});

test("Sequencer effect browser: search any word order, sounds flagged, play", async () => {
  fake.mods.sequencer.active = true;
  fake.modCalls.length = 0;
  try {
    const r = await call("fx.search", { query: "orange fire" });
    assert.deepEqual(r.results.map((x) => x.path), ["jb2a.fire_bolt.orange"]);
    assert.deepEqual(r.roots, ["jb2a", "psfx"]);
    const fire = await call("fx.search", { query: "fire", under: "psfx" });
    assert.deepEqual(fire.results, [{ path: "psfx.impacts.fire.01", sound: false }, { path: "psfx.sounds.fire.whoosh", sound: true }]);
    assert.deepEqual(await call("fx.play", { file: "psfx.sounds.fire.whoosh" }), { played: 1, sound: true }, "a sound plays without a token");
    await call("fx.play", { file: "jb2a.fire_bolt.orange", sound: "psfx.sounds.fire.whoosh" });
    assert.deepEqual(fake.modCalls.filter((c) => c[0] === "sequence").map((c) => c[1]), [
      ["sound:psfx.sounds.fire.whoosh"],
      ["effect:jb2a.fire_bolt.orange", "sound:psfx.sounds.fire.whoosh"],
    ]);
  } finally { fake.mods.sequencer.active = false; }
});

test("playlists keep their order when one starts (so a big world sends one changed playlist, not the whole list)", async () => {
  const before = (await call("state.get")).playlists.map((p) => p.id);
  await call("audio.playlist", { playlistId: "pl2", play: true });
  const after = await call("state.get");
  assert.deepEqual(after.playlists.map((p) => p.id), before);
  assert.deepEqual(before, ["pl1", "pl2"], "by name");
  assert.equal(after.playlists.find((p) => p.id === "pl2").playing, true);
  await call("audio.playlist", { playlistId: "pl2", play: false });
});

test("every scene is listed, not only the navigation bar's (big worlds keep theirs in folders)", async () => {
  const s = await call("state.get");
  assert.deepEqual(s.scenes.map((x) => [x.id, x.nav, x.folder]), [["scene1", true, null], ["scene2", false, null]]);
});

test("Sequencer effect drop-downs: one level at a time, mood ideas at the top", async () => {
  fake.mods.sequencer.active = true;
  try {
    const top = await call("fx.browse", { suggest: true });
    assert.deepEqual(top.children, [
      { name: "jb2a", path: "jb2a", count: 3, leaf: false, sound: false },
      { name: "psfx", path: "psfx", count: 2, leaf: false, sound: false },
    ]);
    assert.deepEqual(top.suggestions, [{ label: "Fire and embers", families: [
      { path: "psfx.impacts.fire", count: 1, name: "fire" },
    ] }], "sounds and spell hits (fire bolt) are not mood ideas");
    assert.deepEqual((await call("fx.browse", { prefix: "jb2a" })).children.map((c) => c.name), ["explosion", "fire_bolt", "healing_generic"]);
    assert.deepEqual((await call("fx.browse", { prefix: "jb2a.fire_bolt" })).children, [{ name: "orange", path: "jb2a.fire_bolt.orange", count: 1, leaf: true, sound: false }]);
    assert.deepEqual((await call("fx.browse", { prefix: "psfx.sounds.fire" })).children[0].sound, true);
    assert.equal((await call("fx.browse", { prefix: "jb2a" })).suggestions, undefined, "ideas only when asked");
  } finally { fake.mods.sequencer.active = false; }
});

test("Item Piles: make a pile, open/lock/show it, status on the token panel, revert", async () => {
  fake.mods.itemPiles.active = true;
  fake.modCalls.length = 0;
  try {
    assert.equal((await call("state.get")).selected[0].pile, null);
    assert.deepEqual(await call("pile.create", { tokenIds: ["tok1"] }), { created: 1 });
    const empty = { items: [], coins: [{ abbr: "PP", name: "PP", img: null, qty: 0 }, { abbr: "GP", name: "GP", img: null, qty: 0 }, { abbr: "SP", name: "SP", img: null, qty: 0 }, { abbr: "CP", name: "CP", img: null, qty: 0 }] };
    assert.deepEqual((await call("state.get")).selected[0].pile, { closed: true, locked: false, ...empty });
    await call("pile.op", { tokenId: "tok1", op: "close" });
    await call("pile.op", { tokenId: "tok1", op: "lock" });
    assert.deepEqual((await call("state.get")).selected[0].pile, { closed: false, locked: true, ...empty });
    await call("pile.op", { tokenId: "tok1", op: "show" });
    assert.deepEqual(fake.modCalls.find((c) => c[0] === "pile.show"), ["pile.show", "tok1", ["u1"]], "shown to online players only");
    await assert.rejects(call("pile.op", { tokenId: "tok1", op: "explode" }), /Unknown loot pile operation/);
    await assert.rejects(call("pile.op", { tokenId: "nope", op: "close" }), /not on the viewed scene/);
    await call("pile.op", { tokenId: "tok1", op: "revert" });
    assert.equal((await call("state.get")).selected[0].pile, null);
  } finally { fake.mods.itemPiles.active = false; fake.pileState.clear(); }
});

test("TokenBar XP and lootable, Break Time on/off reaches the deck", async () => {
  fake.mods.tokenBar.active = true;
  fake.mods.breakTime.active = true;
  fake.modCalls.length = 0;
  try {
    await assert.rejects(call("tokenbar.xp", { xp: 0 }), /positive/);
    await assert.rejects(call("tokenbar.xp", { xp: 300 }), /No party tokens/, "the only token on the scene is a monster");
    assert.deepEqual(await call("tokenbar.lootable", { tokenIds: ["tok1"] }), { converted: 1 });
    assert.deepEqual(fake.modCalls.find((c) => c[0] === "lootable"), ["lootable", ["tok1"]]);
    await call("state.get");
    msgs = msgs.filter((m) => m.kind !== "evt");
    assert.deepEqual(await call("break.start"), { onBreak: true });
    const evt = await waitFor((m) => m.topic === "state.patch" && m.data.gm);
    assert.equal(evt.data.gm.onBreak, true);
    await call("break.end");
    assert.equal((await call("state.get")).gm.onBreak, false);
  } finally { fake.mods.tokenBar.active = false; fake.mods.breakTime.active = false; }
});

test("roll feed: damage rolls carry their own targets; apply goes to them by id and uuid", async () => {
  const s = await call("state.get");
  const cm2 = s.chat.find((m) => m.id === "cm2");
  assert.deepEqual(cm2.targets, [
    { uuid: "Scene.scene1.Token.tok1", name: "Goblin Boss", tokenId: "tok1" },
    { uuid: "Actor.pc1", name: "Seraphine", tokenId: null },
  ], "token target resolved to its id; an off-scene linked PC keeps only its uuid");
  assert.deepEqual(s.chat.find((m) => m.id === "cm1").targets, [], "no targets flag -> empty list");

  game.user.targets.clear(); // the roll's targets are used even with no GM targets
  const gob = fake.tokenActor.system.attributes.hp, sera = fake.pc.system.attributes.hp;
  gob.value = 21; sera.value = 30;
  const r = await call("targets.damage", { tokenIds: ["tok1"], uuids: ["Actor.pc1"], parts: [{ total: 7, type: "slashing", properties: [] }] });
  assert.deepEqual(r.applied.map((a) => [a.tokenId, a.name]), [["tok1", "Goblin Boss"], [null, "Seraphine"]]);
  assert.equal(gob.value, 14);
  assert.equal(sera.value, 23, "off-scene PC damaged through its actor");
  await call("targets.damage", { uuids: ["Actor.pc1", "Scene.scene1.Token.tok1"], amount: 7, heal: true });
  assert.equal(sera.value, 30);
  assert.equal(gob.value, 21, "token uuid on the viewed scene resolves to that token");
  await assert.rejects(call("targets.damage", { uuids: ["Actor.nobody"], amount: 3 }), /could be found/);
});

test("roll feed: table draws show the drawn text", async () => {
  const s = await call("state.get");
  const cm4 = s.chat.find((m) => m.id === "cm4");
  assert.deepEqual(cm4.drawn, ["Dancer"]);
  assert.deepEqual(s.chat.find((m) => m.id === "cm2").drawn, []);
});

test("dice tray rolls and table draws speak as the GM user, not the selected token", async () => {
  await call("roll.formula", { formula: "1d20 + 1d6 + 1", rollMode: "gm" });
  const tray = fake.rolls.findLast((x) => x.fn === "formula");
  assert.equal(tray.speaker.alias, "Gamemaster");
  assert.equal(tray.speaker.token, null);
  await call("table.roll", { tableId: "rt1", rollMode: "blind" });
  const draw = fake.rolls.findLast((x) => x.fn === "draw");
  assert.equal(draw.opts.displayChat, false, "Foundry's own card would speak as the selected token");
  const card = fake.rolls.findLast((x) => x.fn === "tableMessage");
  assert.equal(card.opts.messageData.speaker.alias, "Gamemaster");
  assert.equal(card.opts.messageData.speaker.token, null);
  assert.equal(card.opts.messageOptions.messageMode, "blind");
  assert.equal(card.opts.roll.total, 42);
});

test("roll.check returns the total for the Token tab's result card", async () => {
  const origSkill = fake.tokenActor.rollSkill;
  fake.tokenActor.rollSkill = async () => [{ total: 15, formula: "1d20 + 6", isCritical: false, isFumble: false }];
  try {
    const r = await call("roll.check", { tokenId: "tok1", kind: "skill", key: "ste" });
    assert.deepEqual(r, { ok: true, kind: "check", total: 15, formula: "1d20 + 6", crit: false, fumble: false });
  } finally { fake.tokenActor.rollSkill = origSkill; }
});

test("journal pins: linked page title first, pin label second", async () => {
  fake.scene.notes.set("n2", { id: "n2", x: 10, y: 10, text: "02.1", entryId: "j1", pageId: "p1" });
  try {
    const notes = await call("journal.sceneNotes");
    const n = notes.find((x) => x.note === "02.1");
    assert.equal(n.title, "Arrival");
    assert.equal(n.uuid, "JournalEntry.j1.JournalEntryPage.p1");
  } finally { fake.scene.notes.delete("n2"); }
});

test("combat state: down flag per combatant and Foundry's Skip Defeated setting", async () => {
  const hp = fake.tokenActor.system.attributes.hp;
  hp.value = 0;
  try {
    const s = await call("state.get");
    assert.equal(s.combat.combatants.find((c) => c.id === "c1").down, true);
    assert.equal(s.combat.combatants.find((c) => c.id === "c2").down, false, "no actor -> not down");
    assert.equal(s.combat.skipDefeated, false, "core Skip Defeated off by default");
    fake.settings.set("combatTrackerConfig", { skipDefeated: true });
    assert.equal((await call("state.get")).combat.skipDefeated, true);
  } finally { hp.value = 21; fake.settings.delete("combatTrackerConfig"); }
});

test("doors/lights sharing an area are numbered in reading order", async () => {
  const { placeLabels } = await import("../module/scripts/state.js");
  const labels = placeLabels([
    { kind: "Door", tags: [], area: "O2.1", x: 900, y: 120 },
    { kind: "Door", tags: [], area: "O2.1", x: 100, y: 110 },
    { kind: "Door", tags: [], area: "O2.1", x: 500, y: 800 },
    { kind: "Door", tags: ["Front Gate"], area: "O2.1", x: 0, y: 0 },
    { kind: "Secret door", tags: [], area: "O2.1", x: 0, y: 0 },
    { kind: "Door", tags: [], area: "NW", x: 0, y: 0 },
  ], 100);
  assert.deepEqual(labels, ["Door 2 · O2.1", "Door 1 · O2.1", "Door 3 · O2.1", "Front Gate", "Secret door · O2.1", "Door · NW"]);
});

test("condition keys (no token given) apply to every selected token, matching the first one", async () => {
  const other = { statuses: new Set(["prone"]), uuid: "Actor.other", toggleStatusEffect: async (id, { active }) => { if (active) other.statuses.add(id); else other.statuses.delete(id); } };
  const tok2 = { id: "tok2", name: "Goblin 2", actor: other, document: { hidden: false } };
  const controlled = globalThis.canvas.tokens.controlled;
  controlled.push(tok2);
  fake.tokenActor.statuses.delete("prone");
  try {
    const r = await call("actor.condition", { statusId: "prone", on: "toggle" });
    assert.ok(r.changed.some((x) => x.tokenId === "tok1"), "tokens that changed are in the undo list (ones that already matched are not)");
    assert.deepEqual(omitChanged(r), { statusId: "prone", on: true, count: 2 }, "first token had it off -> both on");
    assert.ok(fake.tokenActor.statuses.has("prone") && other.statuses.has("prone"));
    await call("actor.condition", { statusId: "prone", on: false });
    assert.ok(!fake.tokenActor.statuses.has("prone") && !other.statuses.has("prone"));
    assert.deepEqual(omitChanged(await call("actor.condition", { tokenId: "tok1", statusId: "prone", on: true })), { statusId: "prone", on: true }, "an explicit token still means just that one");
    assert.ok(!other.statuses.has("prone"));
  } finally { controlled.splice(controlled.indexOf(tok2), 1); fake.tokenActor.statuses.add("prone"); }
});

// ---- Sequence keys and the idempotent setters moods compile to ------------------------------

test("sequence.run: steps run in order, with the wait before a step", async () => {
  const runs = fake.macroRuns.length;
  const t0 = Date.now();
  const r = await call("sequence.run", { steps: [
    { action: "scene.darkness", params: { value: 0.5 } },
    { action: "macro.execute", params: { name: "Boom", args: { n: 1 } }, delayMs: 150 },
    { action: "macro.execute", params: { name: "Boom", args: { n: 2 } } },
  ] });
  assert.ok(Date.now() - t0 >= 150, "waited before step 2");
  assert.deepEqual({ ok: r.ok, completed: r.completed, total: r.total, stopped: r.stopped }, { ok: true, completed: 3, total: 3, stopped: false });
  assert.deepEqual(r.results.map((x) => [x.action, x.ok]), [["scene.darkness", true], ["macro.execute", true], ["macro.execute", true]]);
  assert.deepEqual(r.results[0].data, { darkness: 0.5 }, "small results come back");
  assert.equal(fake.scene.environment.darknessLevel, 0.5);
  assert.deepEqual(fake.macroRuns.slice(runs).map((m) => m.n), [1, 2], "in order");
});

test("sequence.run: stopOnError stops at the failing step; false keeps going", async () => {
  const steps = [
    { action: "scene.darkness", params: { value: 0.3 } },
    { action: "door.set", params: { wallId: "w1", state: "ajar" } },
    { action: "scene.darkness", params: { value: 0.7 } },
  ];
  const stop = await call("sequence.run", { steps });
  assert.deepEqual({ ok: stop.ok, completed: stop.completed, stopped: stop.stopped, n: stop.results.length }, { ok: false, completed: 1, stopped: true, n: 2 });
  assert.equal(stop.results[1].error.code, "BAD_PARAMS");
  assert.equal(fake.scene.environment.darknessLevel, 0.3, "step 3 never ran");
  const go = await call("sequence.run", { steps, stopOnError: false });
  assert.deepEqual({ ok: go.ok, completed: go.completed, stopped: go.stopped, n: go.results.length }, { ok: false, completed: 2, stopped: false, n: 3 });
  assert.equal(fake.scene.environment.darknessLevel, 0.7);
});

test("sequence.run rejects nested sequences, read-only and unknown actions, before running anything", async () => {
  fake.scene.environment.darknessLevel = 0.2;
  const first = { action: "scene.darkness", params: { value: 0.9 } };
  for (const bad of [
    [first, { action: "sequence.run", params: { steps: [first] } }],
    [first, { action: "state.get" }],
    [first, { action: "ping" }],
    [first, { action: "debug.stats" }],
    [first, { action: "nope.nothing" }],
    [first, { action: "toString" }],
    [{ ...first, delayMs: 20_000 }],
    [],
    Array.from({ length: 21 }, () => first),
  ]) {
    await assert.rejects(call("sequence.run", { steps: bad }), (e) => e.code === "BAD_PARAMS", JSON.stringify(bad[1] ?? bad.length));
  }
  await assert.rejects(call("sequence.run", {}), (e) => e.code === "BAD_PARAMS");
  assert.equal(fake.scene.environment.darknessLevel, 0.2, "no step ran");
});

test("sequence.run waits for the new canvas after viewing another scene", async () => {
  fake.sceneViews.length = 0;
  const m = game.macros.get("m1");
  const orig = m.execute;
  m.execute = async (scope) => { fake.sceneViews.push("macro"); return orig(scope); };
  try {
    const r = await call("sequence.run", { steps: [{ action: "scene.view", params: { sceneId: "scene2" } }, { action: "macro.execute", params: { name: "Boom" } }] });
    assert.equal(r.ok, true);
    assert.deepEqual(fake.sceneViews, ["scene2", "canvasReady", "macro"]);
  } finally { m.execute = orig; }
});

test("light.set: exactly these lights, one update, only the lights that differ", async () => {
  for (const l of fake.scene.lights) l.hidden = true;
  fake.embedUpdates.length = 0;
  const r = await call("light.set", { on: ["l1", "l3"], exact: true });
  assert.deepEqual(r, { changed: 2, missing: 0, lit: 2 });
  assert.deepEqual(fake.embedUpdates, [["AmbientLight", ["l1", "l3"]]], "one updateEmbeddedDocuments call");
  assert.deepEqual(fake.scene.lights.map((l) => [l.id, !l.hidden]), [["l1", true], ["l2", false], ["l3", true], ["l4", false]]);
  fake.scene.lights.get("l4").hidden = false;
  assert.deepEqual(await call("light.set", { on: ["l1", "l3"], exact: true }), { changed: 1, missing: 0, lit: 2 }, "exact turns the stray light off");
  fake.embedUpdates.length = 0;
  assert.equal((await call("light.set", { on: ["l1", "l3"], exact: true })).changed, 0);
  assert.deepEqual(fake.embedUpdates, [], "already right: no update at all");
  assert.deepEqual(await call("light.set", { off: ["l1"], on: ["gone"] }), { changed: 1, missing: 1, lit: 1 }, "without exact, others are left alone");
  assert.equal(fake.scene.lights.get("l3").hidden, false);
  await assert.rejects(call("light.set", { on: "l1" }), /list/);
});

test("audio.ambientSet turns ambient sounds on and, with exact, the rest off", async () => {
  fake.scene.sounds.get("s1").hidden = true;
  assert.deepEqual(await call("audio.ambientSet", { on: ["s1"] }), { changed: 1, missing: 0 });
  assert.equal(fake.scene.sounds.get("s1").hidden, false);
  assert.deepEqual(await call("audio.ambientSet", { on: [], exact: true }), { changed: 1, missing: 0 });
  assert.equal(fake.scene.sounds.get("s1").hidden, true);
});

test("audio.only: plays what's asked, stops the rest, never restarts what's already playing", async () => {
  const { tavern, playlist } = fake;
  await playlist.playAll(); // Battle playing
  tavern.sounds.get("ts1").playing = true; // Fiddle already playing...
  tavern.sounds.get("ts2").playing = true; // ...and Chatter, which should stop
  tavern.playing = true;
  fake.audioCalls.length = 0;
  const r = await call("audio.only", { tracks: [{ playlistId: "pl2", soundId: "ts1", name: "Fiddle" }], playlists: [] });
  assert.deepEqual(r, { started: 0, stopped: 2, missing: 0 });
  assert.deepEqual(fake.audioCalls, [["stopAll", "pl1"], ["stop", "pl2", "ts2"]], "Fiddle was not touched");
  assert.equal(tavern.sounds.get("ts1").playing, true);
  fake.audioCalls.length = 0;
  assert.deepEqual(await call("audio.only", { tracks: [{ playlistId: "pl2", soundId: "ts1" }] }), { started: 0, stopped: 0, missing: 0 }, "second run changes nothing");
  assert.deepEqual(fake.audioCalls, []);
  const both = await call("audio.only", { tracks: [{ playlistId: "pl2", soundId: "nope", name: "Chatter" }], playlists: [{ playlistId: "pl1" }], stopOthers: false });
  assert.deepEqual(both, { started: 2, stopped: 0, missing: 0 }, "track found by name; whole playlist started");
  assert.deepEqual(fake.audioCalls, [["playAll", "pl1"], ["play", "pl2", "ts2"]]);
  assert.equal((await call("audio.only", { tracks: [{ playlistId: "pl9", soundId: "x" }], stopOthers: false })).missing, 1);
  await call("audio.only", {}); // silence: stops everything
  assert.ok(!playlist.playing && !tavern.playing);
  await assert.rejects(call("audio.only", { tracks: "Fiddle" }), /lists/);
});

test("weather.set: only the difference is toggled, so running it twice changes nothing", async () => {
  await assert.rejects(call("weather.set", { presets: [] }), /FXMaster is not active/);
  fake.mods.fxmaster.active = true;
  fake.modCalls.length = 0;
  try {
    await call("weather.stop");
    fake.modCalls.length = 0;
    const r = await call("weather.set", { presets: ["rain", "fog", "volcano"] });
    assert.deepEqual(r.active, ["rain", "fog"]);
    assert.deepEqual(r.unknown, ["volcano"]);
    const again = await call("weather.set", { presets: ["fog", "rain"] });
    assert.deepEqual(again.toggled, []);
    assert.deepEqual(fake.modCalls.filter((c) => c[0] === "weather.toggle").map((c) => c[1]), ["rain", "fog"], "no extra toggles");
    assert.deepEqual((await call("weather.set", { presets: ["fog"] })).active, ["fog"]);
    assert.deepEqual((await call("weather.set", { presets: [] })).active, []);
  } finally { fake.mods.fxmaster.active = false; }
});

test("setup.inspect: counts, scenes (viewed first), party check names, no weather/effects without the modules", async () => {
  const r = await call("setup.inspect");
  assert.deepEqual(r.system, { id: "dnd5e", version: "6.1.2", title: "dnd5e" });
  assert.equal(r.capabilities.matt, true);
  assert.deepEqual(r.combat, { active: true, started: true, combatants: globalThis.game.combat.combatants.size }, "earlier tests add and remove combatants");
  assert.deepEqual(r.counts, { playlists: 2, playlistsWithTracks: 2, scenes: 2, macros: 1, hotbar: 1, tables: 1, party: 1, journals: 1 }, "the hotbar slot pointing at a deleted macro doesn't count");
  assert.deepEqual(r.scenes, [
    { id: "scene1", name: "Goblin Cave", active: true, viewed: true, doors: 2, lights: 4, notes: 1, sounds: 1, tiles: 1 },
    { id: "scene2", name: "Tavern", active: false, viewed: false, doors: 0, lights: 0, notes: 0, sounds: 0, tiles: 0 },
  ]);
  assert.deepEqual(r.checks.skills, [{ kind: "skill", key: "prc", label: "Perception" }], "names only, no modifiers");
  assert.equal(r.weather, null);
  assert.equal(r.effects, null);
  await assert.rejects(call("sequence.run", { steps: [{ action: "setup.inspect" }] }), /can't be used inside a sequence/);
});

test("setup.inspect: FXMaster presets and a few Sequencer effects when those modules are active", async () => {
  fake.mods.fxmaster.active = true;
  fake.mods.sequencer.active = true;
  try {
    const r = await call("setup.inspect");
    assert.deepEqual(r.weather.presets.map((p) => p.name), ["rain", "fog", "heat-wave"]);
    assert.deepEqual(r.effects, [
      { label: "Explosion", path: "jb2a.explosion.01.orange" },
      { label: "Healing", path: "jb2a.healing_generic.200px.blue" },
      { label: "Fire", path: "psfx.impacts.fire.01" },
    ], "one per word, shortest path, never a sound");
  } finally { fake.mods.fxmaster.active = false; fake.mods.sequencer.active = false; }
});

// ---- Group damage with saves ----------------------------------------------------------------------
function withSaves() {
  const { tokenActor: gob, pc } = fake;
  const saved = { gs: gob.rollSavingThrow, ps: pc.rollSavingThrow, calc: gob.calculateDamage, ad: gob.applyDamage };
  const calls = [];
  // Goblin rolls 9 (fails DC 15), Seraphine rolls 17 (passes). isSuccess comes from config.target, like dnd5e.
  const save = (who, total) => async (config, dialog, message) => {
    calls.push({ who, config, dialog, message });
    return [{ total, formula: "1d20 + 2", dice: [{ total: total - 2 }], isSuccess: config.target != null ? total >= config.target : undefined }];
  };
  gob.rollSavingThrow = save("gob", 9);
  pc.rollSavingThrow = save("pc", 17);
  // Fire resistance halves fire parts (floored), like dnd5e's calculateDamage.
  gob.calculateDamage = (damages, { multiplier = 1 } = {}) => damages.map((d) => ({ ...d, value: Math.floor(d.value * multiplier * (d.type === "fire" ? 0.5 : 1)) }));
  gob.applyDamage = async (damages, options = {}) => {
    gob.damageCalls.push({ amt: damages, options });
    const out = Array.isArray(damages) && !options.ignore ? gob.calculateDamage(damages, options) : (Array.isArray(damages) ? damages : [{ value: damages }]).map((d) => ({ value: Math.floor(d.value * (options.multiplier ?? 1)) }));
    const raw = out.reduce((n, d) => n + d.value, 0);
    const hp = gob.system.attributes.hp;
    const fromTemp = Math.min(hp.temp ?? 0, Math.max(0, raw));
    hp.temp = (hp.temp ?? 0) - fromTemp;
    hp.value = Math.max(0, Math.min(hp.max, hp.value - (raw - fromTemp)));
    Hooks.callAll("updateActor", gob, {});
  };
  const restore = () => Object.assign(gob, { rollSavingThrow: saved.gs, calculateDamage: saved.calc, applyDamage: saved.ad }) && (pc.rollSavingThrow = saved.ps);
  return { calls, restore };
}

test("chat: a save spell's damage card carries its save (DC, ability, half on a save); an attack guesses from the item", async () => {
  const saveAct = { type: "save", save: { ability: new Set(["dex"]), dc: { value: 15 } }, damage: { onSave: "half" } };
  const item = { name: "Fireball", system: { activities: new Map([["s1", saveAct]]) } };
  saveAct.item = item;
  const attackAct = { type: "attack", item: { name: "Poison Dart", system: { activities: [{ type: "attack" }, { type: "save", save: { ability: ["con"], dc: { value: 12 } }, damage: { onSave: "none" } }] } } };
  item.system.activities.find = function (fn) { return [...this.values()].find(fn); };
  attackAct.item.system.activities.find = attackAct.item.system.activities.find.bind(attackAct.item.system.activities);
  const mk = (id, act) => Object.assign(new (fake.scene.constructor)("ChatMessage", { id, timestamp: 9, speaker: { alias: "Wizard" }, flavor: "Damage", content: "",
    flags: { dnd5e: { roll: { type: "damage" } } }, rolls: [{ formula: "8d6", total: 28, options: { type: "fire", properties: new Set() } }], whisper: [], blind: false }), { getAssociatedActivity: () => act });
  game.messages.set("cm5", mk("cm5", saveAct));
  game.messages.set("cm6", mk("cm6", attackAct));
  try {
    const s = await call("state.get");
    assert.deepEqual(s.chat.find((m) => m.id === "cm5").save, { abilities: ["dex"], dc: 15, onSave: "half", item: "Fireball" });
    assert.deepEqual(s.chat.find((m) => m.id === "cm6").save, { abilities: ["con"], dc: 12, onSave: "none", item: "Poison Dart", guessed: true });
    assert.equal(s.chat.find((m) => m.id === "cm2").save, null, "no activity: no save");
    assert.deepEqual(s.saveOptions, [{ key: "str", label: "Strength" }, { key: "dex", label: "Dexterity" }]);
  } finally { game.messages.delete("cm5"); game.messages.delete("cm6"); }
});

test("damage.prepare: saves rolled for everyone, NPC saves GM-only, estimates after resistance", async () => {
  const { calls, restore } = withSaves();
  try {
    const r = await call("damage.prepare", { tokenIds: ["tok1"], uuids: ["Actor.pc1"], parts: [{ total: 20, type: "fire" }], save: { key: "dex", dc: 15, onSave: "half" }, rollMode: "public", mode: "adv" });
    assert.deepEqual(r.save, { key: "dex", label: "Dexterity", dc: 15, onSave: "half" });
    assert.equal(r.total, 20);
    const [gob, sera] = r.rows;
    assert.deepEqual([gob.key, gob.name, gob.pc, gob.save.outcome, gob.save.total, gob.save.nat], ["tok1", "Goblin Boss", false, "failure", 9, 7]);
    assert.deepEqual(gob.estimate, { full: 10, half: 5, double: 20 }, "fire resistance halves it");
    assert.deepEqual([sera.key, sera.pc, sera.save.outcome], ["Actor.pc1", true, "success"]);
    assert.deepEqual(sera.estimate, { full: 20, half: 10, double: 40 }, "no calculateDamage: plain maths");
    const byWho = Object.fromEntries(calls.map((c) => [c.who, c]));
    assert.equal(byWho.gob.message.rollMode, "gm", "NPC saves stay secret on a public band");
    assert.equal(byWho.pc.message.rollMode, "public");
    assert.equal(byWho.gob.config.target, 15);
    assert.equal(byWho.gob.config.advantage, true);
    assert.equal(byWho.gob.dialog.configure, false);
    calls.length = 0;
    await call("damage.prepare", { tokenIds: ["tok1"], amount: 6, save: { key: "dex", dc: 15 }, rollMode: "blind" });
    assert.equal(calls[0].message.rollMode, "blind", "a blind band hides NPC saves from players too");
    const noRoll = await call("damage.prepare", { tokenIds: ["tok1"], amount: 6, save: { key: "dex", dc: 15 }, roll: false });
    assert.equal(noRoll.rows[0].save, null);
    calls.length = 0;
    const ask = await call("damage.prepare", { tokenIds: ["tok1"], uuids: ["Actor.pc1"], amount: 6, save: { key: "dex", dc: 15 }, playerSaves: true });
    const [g2, s2] = ask.rows;
    assert.equal(g2.ask, undefined, "monsters are still rolled by the deck");
    assert.equal(g2.save.total, 9);
    assert.deepEqual([s2.ask, s2.actorId, s2.save], [true, "pc1", null], "an online player rolls their own");
    assert.deepEqual(calls.map((c) => c.who), ["gob"]);
    game.users.get("u1").active = false;
    try {
      const off = await call("damage.prepare", { uuids: ["Actor.pc1"], amount: 6, save: { key: "dex", dc: 15 }, playerSaves: true });
      assert.equal(off.rows[0].ask, undefined, "player offline: the deck rolls for them");
      assert.equal(off.rows[0].save.outcome, "success");
    } finally { game.users.get("u1").active = true; }
    const heal = await call("damage.prepare", { tokenIds: ["tok1"], amount: 6, heal: true, save: { key: "dex" } });
    assert.equal(heal.save, null, "healing never asks for a save");
    await assert.rejects(call("damage.prepare", { tokenIds: ["tok1"], amount: 0 }), /Nothing to apply/);
    await assert.rejects(call("damage.prepare", { tokenIds: ["tok1"], amount: 5, save: { key: "" } }), /Pick which save/);
    game.user.targets.clear();
    await assert.rejects(call("damage.prepare", { amount: 5 }), /Target a token first/);
  } finally { restore(); }
});

test("damage.prepare: one creature's failed save is reported on its row, the others still roll", async () => {
  const { restore } = withSaves();
  fake.pc.rollSavingThrow = async () => null; // cancelled
  try {
    const r = await call("damage.prepare", { tokenIds: ["tok1"], uuids: ["Actor.pc1"], amount: 10, save: { key: "dex", dc: 15 } });
    assert.equal(r.rows[0].save.outcome, "failure");
    assert.equal(r.rows[1].save, null);
    assert.match(r.rows[1].error, /cancelled/);
  } finally { restore(); }
});

test("damage.applyRows: per-row multiplier keeps resistance, override is exact, then undo restores HP and temp HP", async () => {
  const { restore } = withSaves();
  const gob = fake.tokenActor.system.attributes.hp, sera = fake.pc.system.attributes.hp;
  Object.assign(gob, { value: 21, temp: 3 }); sera.value = 30;
  try {
    const r = await call("damage.applyRows", { parts: [{ total: 20, type: "fire" }], rows: [{ tokenId: "tok1", multiplier: 1 }, { uuid: "Actor.pc1", override: 4 }] });
    assert.deepEqual(r.applied.map((a) => [a.key, a.dealt]), [["tok1", 10], ["Actor.pc1", 4]]);
    assert.deepEqual([gob.value, gob.temp, sera.value], [14, 0, 26], "10 fire after resistance: 3 temp then 7 HP");
    assert.ok(r.undoId);
    const u = await call("damage.undo", { undoId: r.undoId });
    assert.deepEqual(u.restored.map((x) => x.name), ["Goblin Boss", "Seraphine"]);
    assert.deepEqual([gob.value, gob.temp, sera.value], [21, 3, 30]);
    await assert.rejects(call("damage.undo", { undoId: r.undoId }), /can't be undone/);
    const zero = await call("damage.applyRows", { amount: 8, rows: [{ tokenId: "tok1", multiplier: 0 }] });
    assert.equal(zero.applied[0].dealt, 0);
    assert.equal(zero.undoId, null, "nothing changed, nothing to undo");
    await assert.rejects(call("damage.applyRows", { amount: 8, rows: [{ tokenId: "tok1", override: -2 }] }), /0 or more/);
    await assert.rejects(call("damage.applyRows", { amount: 8, rows: [] }), /No rows/);
  } finally { restore(); }
});

test("damage.undo skips a creature whose HP changed since, unless forced; targets.damage is undoable too", async () => {
  const { restore } = withSaves();
  const gob = fake.tokenActor.system.attributes.hp;
  Object.assign(gob, { value: 21, temp: 0 });
  try {
    const r = await call("damage.applyRows", { amount: 6, rows: [{ tokenId: "tok1", multiplier: 1 }] });
    assert.equal(gob.value, 15);
    gob.value = 12; // hit again by something else
    const u = await call("damage.undo", { undoId: r.undoId });
    assert.deepEqual(u.skipped, [{ name: "Goblin Boss", reason: "changed" }]);
    assert.equal(gob.value, 12);
    assert.equal(u.undoId, r.undoId, "still undoable with force");
    const f = await call("damage.undo", { undoId: r.undoId, force: true });
    assert.equal(f.restored.length, 1);
    assert.equal(gob.value, 21);
    const t = await call("targets.damage", { tokenIds: ["tok1"], amount: 5 });
    assert.equal(gob.value, 16);
    await call("damage.undo", { undoId: t.undoId });
    assert.equal(gob.value, 21);
  } finally { restore(); }
});

// ---- Table tools ------------------------------------------------------------------------------------
test("time.advance moves world time and the gm slice shows it (plain label without a calendar module)", async () => {
  game.time.worldTime = 3600 * 30; // day 2, 06:00
  const r = await call("time.advance", { seconds: 600 });
  assert.deepEqual(r, { worldTime: 3600 * 30 + 600, label: "Day 2 · 06:10", source: "core" });
  const s = await call("state.get");
  assert.equal(s.gm.time.label, "Day 2 · 06:10");
  assert.equal(s.gm.canRest, true, "dnd5e can rest");
  await assert.rejects(call("time.advance", { seconds: 0 }), /non-zero/);
  await assert.rejects(call("time.advance", { seconds: 99999999 }), /30 days/);
  game.time.calendar = { format: (t) => "0000-01-02 06:10:00" }; // core's default prints a bare timestamp
  assert.equal((await call("state.get")).gm.time.label, "Day 2 · 06:10", "bare timestamps fall back to Day N · HH:MM");
  game.time.calendar = { format: () => "Hammer 3rd, 06:10" };
  assert.equal((await call("state.get")).gm.time.label, "Hammer 3rd, 06:10", "a real calendar format is used");
  delete game.time.calendar;
  game.seasonsStars = { api: { getCurrentDate: () => ({}), formatDate: () => "3rd of Hammer, 1492 DR" } };
  game.modules.set("seasons-and-stars", { active: true });
  try {
    assert.deepEqual(await call("time.advance", { seconds: -600 }), { worldTime: 3600 * 30, label: "3rd of Hammer, 1492 DR", source: "Seasons & Stars" });
  } finally { game.modules.delete("seasons-and-stars"); delete game.seasonsStars; }
});

test("party.rest: every PC rests with no dialog; a failure is reported per character; time can move on", async () => {
  const calls = [];
  fake.pc.shortRest = async (o) => { calls.push(["short", o]); return {}; };
  fake.pc.longRest = async (o) => { calls.push(["long", o]); fake.pc.system.attributes.hp.value = 38; return {}; };
  try {
    const t0 = game.time.worldTime;
    const r = await call("party.rest", { kind: "long", advance: true });
    assert.deepEqual(r.results, [{ actorId: "pc1", name: "Seraphine", ok: true, hp: [38, 38], changes: ["HP 30 → 38"] }]);
    assert.deepEqual(calls[0], ["long", { dialog: false, chat: true, newDay: true, advanceTime: false }]);
    assert.equal(game.time.worldTime - t0, 8 * 3600);
    assert.ok(r.time.label);
    fake.pc.shortRest = async () => false;
    const s = await call("party.rest", { kind: "short" });
    assert.deepEqual(s.results.map((x) => [x.ok, x.error]), [[false, "The rest was cancelled"]]);
    assert.equal(s.time, null);
    await assert.rejects(call("party.rest", { kind: "nap" }), /short.*long/);
  } finally { delete fake.pc.shortRest; delete fake.pc.longRest; fake.pc.system.attributes.hp.value = 30; }
});

test("encounter.reveal: unhides the hidden NPCs, adds them to combat and starts; nothing hidden is an error", async () => {
  const doc = fake.token.document;
  const was = { started: fake.combat.started };
  doc.hidden = true;
  fake.combat.started = false;
  fake.combat.startCombat = async function () { this.started = true; };
  try {
    const r = await call("encounter.reveal", {});
    assert.equal(doc.hidden, false);
    const { party, ...rest } = r;
    // Two combatants still have no initiative (a PC and Skum): round 1 waits for them instead of starting mid-order.
    assert.deepEqual(rest, { revealed: 1, added: 0, rolled: 0, started: false, waiting: ["Unowned PC", "Skum"], names: ["Goblin Boss"] }, "already in combat with initiative: not added or rolled again");
    assert.equal(fake.combat.started, false);
    await assert.rejects(call("encounter.reveal", {}), /No hidden tokens/);
    // Once everyone has a number, Reveal & fight starts the fight.
    const unrolled = fake.combat.combatants.filter((c) => c.initiative == null);
    for (const c of unrolled) c.initiative = 5;
    doc.hidden = true;
    try { assert.equal((await call("encounter.reveal", {})).started, true); } finally { for (const c of unrolled) c.initiative = null; }
  } finally { doc.hidden = false; fake.combat.started = was.started; delete fake.combat.startCombat; }
});

test("view.pull pulls each connected player who is elsewhere; view.ping pings the selected token with pull", async () => {
  game.socket.sent.length = 0;
  const player = game.users.get("u1");
  player.viewedScene = "scene2";
  const r = await call("view.pull");
  assert.deepEqual(r, { scene: "Goblin Cave", pulled: ["Alex"], online: 1 });
  assert.deepEqual(game.socket.sent, [["pullToScene", "scene1", "u1"]]);
  player.viewedScene = "scene1";
  assert.deepEqual((await call("view.pull")).pulled, [], "already there");
  const pings = [];
  canvas.ping = async (pt, o) => pings.push([pt, o]);
  try {
    await call("view.ping", {});
    assert.deepEqual(pings[0], [{ x: 150, y: 150 }, { pull: true }]);
    await call("view.ping", { x: 10, y: 20, pull: false });
    assert.deepEqual(pings[1], [{ x: 10, y: 20 }, { pull: false }]);
  } finally { delete canvas.ping; }
});

test("audio.volume sets one track or the whole playlist for everyone; state carries track volume", async () => {
  const { tavern } = fake;
  const ups = [];
  tavern.updateEmbeddedDocuments = async (type, list) => { ups.push([type, list]); for (const u of list) tavern.sounds.get(u._id).volume = u.volume; };
  try {
    assert.deepEqual(await call("audio.volume", { playlistId: "pl2", soundId: "ts1", volume: 0.3 }), { volume: 0.3, tracks: 1 });
    assert.deepEqual(ups[0], ["PlaylistSound", [{ _id: "ts1", volume: 0.3 }]]);
    assert.equal((await call("audio.volume", { playlistId: "pl2", volume: 0.8 })).tracks, tavern.sounds.size);
    const s = await call("state.get");
    assert.equal(s.playlists.find((p) => p.id === "pl2").sounds.find((t) => t.id === "ts1").volume, 0.8);
    await assert.rejects(call("audio.volume", { playlistId: "pl2", volume: 2 }), /between 0 and 1/);
  } finally { delete tavern.updateEmbeddedDocuments; }
});

test("Token Magic FX: presets listed, a preset toggles on the selected token, clear removes all; off without the module", async () => {
  await assert.rejects(call("tmfx.presets"), /Token Magic FX is not active/);
  const filters = new Map();
  globalThis.TokenMagic = {
    getPresets: (lib) => (lib === "tmfx-main" ? [{ name: "glow" }, { name: "fire" }] : []),
    getPreset: ({ name }) => (["glow", "fire"].includes(name) ? [{ filterType: name, filterId: name }] : undefined),
    hasFilterId: (t, id) => !!filters.get(t.id)?.has(id),
    addUpdateFilters: async (t, p) => { (filters.get(t.id) ?? filters.set(t.id, new Set()).get(t.id)).add(p[0].filterId); },
    deleteFilters: async (t, id) => { if (id) filters.get(t.id)?.delete(id); else filters.delete(t.id); },
  };
  game.modules.set("tokenmagic", { active: true });
  try {
    assert.equal((await call("state.get")).capabilities.tokenmagic, true);
    assert.deepEqual((await call("tmfx.presets")).presets, ["fire", "glow"]);
    assert.deepEqual(await call("tmfx.apply", { preset: "glow" }), { on: true, tokens: 1 });
    assert.ok(filters.get("tok1").has("glow"));
    assert.deepEqual(await call("tmfx.apply", { preset: "glow" }), { on: false, tokens: 1 }, "toggle");
    await call("tmfx.apply", { preset: "fire", on: true });
    await call("tmfx.clear");
    assert.equal(filters.has("tok1"), false);
    await assert.rejects(call("tmfx.apply", { preset: "nope" }), /No Token Magic preset/);
  } finally { game.modules.delete("tokenmagic"); delete globalThis.TokenMagic; }
});

test("Scene Transitions: a title card through the module's api, with the scene's background by default", async () => {
  await assert.rejects(call("scene.transition", { text: "Hi" }), /Scene Transitions is not active/);
  const sent = [];
  game.modules.set("scene-transitions", { active: true, api: { macro: async (o, show) => sent.push([o, show]) } });
  fake.scene.background = { src: "maps/cave.webp" };
  try {
    const r = await call("scene.transition", { sceneId: "scene1", text: "<h1>The Cave</h1>", seconds: 3 });
    assert.deepEqual(r, { ok: true, scene: "Goblin Cave" });
    assert.equal(sent[0][0].sceneID, "scene1");
    assert.equal(sent[0][0].bgImg, "maps/cave.webp");
    assert.equal(sent[0][0].delay, 3000);
    assert.equal(sent[0][1], true);
    await assert.rejects(call("scene.transition", { sceneId: "nope" }), /Scene not found/);
  } finally { game.modules.delete("scene-transitions"); delete fake.scene.background; }
});

test("a faded darkness change is read again when the fade ends, so the deck isn't left on the old value", async () => {
  const { scene } = fake;
  msgs.length = 0;
  scene.environment.darknessLevel = 0.2;
  await scene.update({ "environment.darknessLevel": 0.2 }, { animateDarkness: 150 });
  scene.environment.darknessLevel = 0.9; // the value only settles after the fade (no update hook)
  const patch = await waitFor((m) => m.kind === "evt" && m.topic === "state.patch" && m.data.scene?.darkness === 0.9, 2000);
  assert.equal(patch.data.scene.darkness, 0.9);
  scene.environment.darknessLevel = 0.2;
});

test("party.restPreview says what each PC should get back; party.rest reports what actually changed", async () => {
  const { pc } = fake;
  const sys = pc.system;
  const saved = structuredClone({ hp: sys.attributes.hp, hd: sys.attributes.hd, ex: sys.attributes.exhaustion, spells: sys.spells });
  const savedItems = pc.items;
  Object.assign(sys.attributes.hp, { value: 20, max: 38 });
  sys.attributes.hd = { value: 2, max: 5 };
  sys.attributes.exhaustion = 1;
  sys.spells = { spell1: { value: 1, max: 3 }, spell2: { value: 2, max: 2 }, pact: { value: 0, max: 1 } };
  pc.items = new Map([["it1", { id: "it1", name: "Channel Divinity", system: { uses: { value: 0, max: 2, recovery: [{ period: "sr" }] } } }],
    ["it2", { id: "it2", name: "Lucky", system: { uses: { value: 1, max: 3, recovery: [{ period: "lr" }] } } }],
    ["it3", { id: "it3", name: "Wand", system: { uses: { value: 3, max: 7, recovery: [{ period: "dawn" }] } } }]]);
  pc.longRest = async () => { Object.assign(sys.attributes.hp, { value: 38 }); sys.attributes.hd.value = 4; sys.attributes.exhaustion = 0; sys.spells.spell1.value = 3; sys.spells.pact.value = 1; pc.items.get("it1").system.uses.value = 2; pc.items.get("it2").system.uses.value = 3; return {}; };
  pc.shortRest = async () => ({});
  try {
    const long = await call("party.restPreview", { kind: "long" });
    assert.deepEqual(long.actors[0].gains, ["HP 20 → 38", "up to 2 hit dice", "3 spell slots", "Channel Divinity, Lucky recharge", "exhaustion 1 → 0"]);
    const short = await call("party.restPreview", { kind: "short" });
    assert.deepEqual(short.actors[0].gains, ["HP 20/38 (players spend hit dice)", "1 spell slot", "Channel Divinity recharge"], "short: pact slots and short-rest uses only");
    const r = await call("party.rest", { kind: "long" });
    assert.deepEqual(r.results[0].changes, ["HP 20 → 38", "2 hit dice back", "3 spell slots back", "exhaustion 1 → 0", "Channel Divinity, Lucky recharged"]);
    const s = await call("party.rest", { kind: "short" });
    assert.deepEqual(s.results[0].changes, []);
  } finally {
    Object.assign(sys.attributes.hp, saved.hp); sys.attributes.hd = saved.hd; sys.attributes.exhaustion = saved.ex; sys.spells = saved.spells; pc.items = savedItems;
    delete pc.longRest; delete pc.shortRest;
  }
});

// ---- Combat helpers -------------------------------------------------------------------------------
test("concentration: losing HP while concentrating prompts the deck with the DC; roll and end it", async () => {
  const gob = fake.tokenActor;
  gob.statuses.add("concentrating");
  gob.concentration = { effects: new Set([{ name: "Bless" }]) };
  try {
    await gob.update({ "system.attributes.hp.value": 21, "system.attributes.hp.temp": 0 }); // known pool
    msgs.length = 0;
    await gob.update({ "system.attributes.hp.value": 9 }); // 12 damage
    const evt = await waitFor((m) => m.kind === "evt" && m.topic === "concentration");
    assert.deepEqual({ ...evt.data, at: 0 }, { actorId: "actor1", tokenId: "tok1", name: "Goblin Boss", img: "icons/goblin.webp", damage: 12, dc: 10, spell: "Bless", at: 0 });
    await gob.update({ "system.attributes.hp.value": 9 }); // no change: no prompt
    await gob.update({ "system.attributes.hp.value": 21 }); // healing: no prompt
    msgs.length = 0;
    await gob.update({ "system.attributes.hp.value": 0 }); // 21 damage -> DC 10
    assert.equal((await waitFor((m) => m.kind === "evt" && m.topic === "concentration")).data.dc, 10);
    gob.rollConcentration = async (config, dialog, message) => [{ total: 8, isSuccess: 8 >= config.target, config, message }];
    const r = await call("concentration.roll", { tokenId: "tok1", dc: 14 });
    assert.deepEqual(r, { name: "Goblin Boss", total: 8, dc: 14, outcome: "failure", still: true });
    gob.endConcentration = async () => { gob.statuses.delete("concentrating"); };
    assert.deepEqual(await call("concentration.end", { tokenId: "tok1" }), { name: "Goblin Boss", still: false });
    await assert.rejects(call("concentration.roll", { tokenId: "tok1", dc: "x" }), /DC must be a number/);
    // A card still showing on another deck can't roll a second save once concentration has ended.
    await assert.rejects(call("concentration.roll", { tokenId: "tok1", dc: 10 }), /isn't concentrating any more/);
  } finally {
    gob.statuses.delete("concentrating"); delete gob.concentration; delete gob.rollConcentration; delete gob.endConcentration;
    gob.system.attributes.hp.value = 21;
  }
});

test("legendary actions: spend, give back, refill; tracker carries boss info; reaction and delay", async () => {
  const gob = fake.tokenActor;
  gob.system.resources = { legact: { max: 3, spent: 0, value: 3 }, lair: { value: true, initiative: 20 } };
  const { combat } = fake;
  const updates = [];
  combat.update = async (u) => { updates.push(u); Object.assign(combat, u); };
  try {
    assert.deepEqual(await call("combat.legendary", { combatantId: "c1" }), { name: "Goblin Boss", kind: "leg", value: 2, max: 3 });
    assert.equal(gob.system.resources.legact.spent, 1);
    assert.deepEqual(await call("combat.legendary", { combatantId: "c1", delta: 1 }), { name: "Goblin Boss", kind: "leg", value: 3, max: 3 });
    await call("combat.legendary", { combatantId: "c1" }); await call("combat.legendary", { combatantId: "c1" });
    assert.equal((await call("combat.legendary", { combatantId: "c1", reset: true })).value, 3);
    await assert.rejects(call("combat.legendary", { combatantId: "c1", kind: "res" }), /no legendary resistances/);
    gob.system.resources.legact.value = 3;
    const s = await call("state.get");
    assert.deepEqual(s.combat.combatants.find((c) => c.id === "c1").boss, { leg: [3, 3], res: null, lair: 20 });
    assert.equal((await call("combat.reaction", { combatantId: "c2", used: true })).used, true);
    // Delay the current creature (Goblin Boss): it goes just below the next one (Seraphine) and the turn moves on.
    combat.turn = 0;
    const d = await call("combat.delay", { combatantId: "c1" });
    const sera = combat.combatants.get("c2").initiative;
    assert.deepEqual(d, { name: "Goblin Boss", after: "Seraphine", initiative: Math.round((sera - 0.01) * 100) / 100 });
    assert.deepEqual(updates.at(-1), { turn: 1 });
    const turns = combat.turns;
    combat.turns = turns.filter((t) => combat.combatants.has(t.id)); // like Foundry: removed combatants leave the order
    try { await assert.rejects(call("combat.delay", { combatantId: combat.turns.at(-1).id }), /already last/); } finally { combat.turns = turns; }
  } finally {
    delete gob.system.resources; gob.system.resources = {}; delete combat.update;
    const c1 = combat.combatants.get("c1"); c1.initiative = 17; combat.turn = 0;
  }
});

// ---- Optional-module extras ----------------------------------------------------------------------
test("Midi-QOL: damage waiting on a GM card is listed; apply exact, halve or skip; handled targets drop off", async () => {
  game.modules.set("midi-qol", { active: true });
  const gob = fake.tokenActor;
  gob.system.attributes.hp.value = 21;
  const card = new (fake.scene.constructor)("ChatMessage", { id: "midi1", timestamp: 20, speaker: { alias: "Gamemaster" }, flavor: "Fireball", content: "", rolls: [], whisper: ["gm1"],
    system: { autoApplyDamage: "noCard" },
    flags: { "midi-qol": { undoDamage: [
      { targetUuid: "Scene.scene1.Token.tok1", actorUuid: "Actor.actor1", totalDamage: 14, damageDetail: [{ value: 14, type: "fire" }] },
      { targetUuid: "Actor.pc1", actorUuid: "Actor.pc1", totalDamage: 9, damageDetail: [{ value: 9, type: "fire" }] },
    ] } } });
  game.messages.set("midi1", card);
  const prevSync = globalThis.fromUuidSync;
  globalThis.fromUuidSync = (u) => ({ "Scene.scene1.Token.tok1": Object.assign(fake.token.document, { documentName: "Token", object: fake.token, actor: gob }), "Actor.actor1": gob, "Actor.pc1": fake.pc })[u] ?? null;
  try {
    let s = await call("state.get");
    assert.equal(s.capabilities.midi, true);
    assert.deepEqual(s.chat.find((m) => m.id === "midi1").midi.map((r) => [r.name, r.amount]), [["Goblin Boss", 14], ["Seraphine", 9]]);
    const a = await call("midi.apply", { messageId: "midi1", key: "Scene.scene1.Token.tok1", multiplier: 0.5 });
    assert.equal(a.dealt, 7);
    assert.equal(gob.system.attributes.hp.value, 14);
    await call("midi.apply", { messageId: "midi1", key: "Actor.pc1", skip: true });
    s = await call("state.get");
    assert.equal(s.chat.find((m) => m.id === "midi1").midi, null, "both handled");
    await assert.rejects(call("midi.apply", { messageId: "midi1", key: "Actor.pc1" }), /Already handled/);
    await assert.rejects(call("midi.apply", { messageId: "nope", key: "x" }), /card is gone/);
  } finally { game.messages.delete("midi1"); game.modules.delete("midi-qol"); globalThis.fromUuidSync = prevSync; gob.system.attributes.hp.value = 21; }
});

test("Syrinscape: search moods first, play a mood or an element, stop all; a refused play is explained", async () => {
  const played = [];
  const sounds = [{ id: "e:1", name: "Light rain", soundset: "Effects: Rain", type: "element" }, { id: "m:9", name: "Tavern night", soundset: "Taverns", type: "mood" }, { id: "e:2", name: "Thunder rain", soundset: "Storms", type: "element" }];
  globalThis.syrinscapeControl = { storage: { soundData: new Map(sounds.map((x) => [x.id, x])) },
    utils: { playMood: async (id) => played.push(["mood", id]) && true, playElement: async (id) => (id === "e:404" ? false : played.push(["el", id]) && true), stopAll: async () => played.push(["stop"]) } };
  game.modules.set("syrinscape-control", { active: true });
  try {
    assert.equal((await call("state.get")).capabilities.syrinscape, true);
    const r = await call("syrinscape.search", { query: "rain" });
    assert.deepEqual(r.results.map((x) => x.id), ["e:1", "e:2"]);
    assert.deepEqual((await call("syrinscape.search", { query: "" })).results.map((x) => x.id)[0], "m:9", "moods first");
    await call("syrinscape.play", { id: "m:9" }); await call("syrinscape.play", { id: "e:2" }); await call("syrinscape.stopAll");
    assert.deepEqual(played, [["mood", "m:9"], ["el", "e:2"], ["stop"]]);
    await assert.rejects(call("syrinscape.play", { id: "e:404" }), /signed in/);
  } finally { game.modules.delete("syrinscape-control"); delete globalThis.syrinscapeControl; }
});

test("Monk's Common Display: the table display's mode is read and set (global or per scene)", async () => {
  const mcd = new Map([["screen", "gm"], ["focus", "gm"], ["screen-toggle", false], ["focus-toggle", false], ["per-scene", false]]);
  const origGet = game.settings.get, origSet = game.settings.set;
  game.settings.settings = new Map([["monks-common-display.screen", {}]]);
  game.settings.get = (m, k) => (m === "monks-common-display" ? mcd.get(k) : origGet(m, k));
  game.settings.set = async (m, k, v) => (m === "monks-common-display" ? mcd.set(k, v) : origSet(m, k, v));
  game.modules.set("monks-common-display", { active: true });
  fake.scene.setFlag = async (m, k, v) => { fake.scene.flags[m] = { ...(fake.scene.flags[m] ?? {}), [k]: v }; };
  fake.scene.getFlag = (m, k) => fake.scene.flags?.[m]?.[k];
  try {
    assert.deepEqual((await call("state.get")).gm.display, { screen: "gm", focus: "gm", screenOn: false, focusOn: false, perScene: false });
    assert.deepEqual(await call("display.set", { screen: "combat", screenOn: true }), { screen: "combat", focus: "gm", screenOn: true, focusOn: false, perScene: false });
    mcd.set("per-scene", true);
    await call("display.set", { focus: "controlled" });
    assert.equal(fake.scene.flags["monks-common-display"].focus, "controlled", "per-scene mode writes the scene flag");
    await assert.rejects(call("display.set", { screen: "everything" }), /must be gm, scene/);
  } finally { game.settings.get = origGet; game.settings.set = origSet; delete game.settings.settings; game.modules.delete("monks-common-display"); delete fake.scene.flags["monks-common-display"]; delete fake.scene.setFlag; delete fake.scene.getFlag; }
});

test("Monk's Enhanced Journal: slideshows listed with their state; play, next and stop through the slideshow sheet", async () => {
  const calls = [];
  const page = { flags: { "monks-enhanced-journal": { playstate: "stopped", slides: [{}, {}, {}] } } };
  page._getSheetClass = () => class { constructor({ document }) { this.doc = document; }
    async playSlideshow() { calls.push("play"); page.flags["monks-enhanced-journal"].playstate = "playing"; }
    async pauseSlideshow() { calls.push("pause"); } async stopSlideshow() { calls.push("stop"); page.flags["monks-enhanced-journal"].playstate = "stopped"; }
    nextSlide() { calls.push("next"); } previousSlide() { calls.push("prev"); } };
  const show = { id: "ss1", name: "Villain reveal", pages: { contents: [page] } };
  game.journal.set("ss1", show);
  game.MonksEnhancedJournal = { getMEJType: (j) => (j.id === "ss1" ? "slideshow" : "base"), fixType: () => {} };
  game.modules.set("monks-enhanced-journal", { active: true });
  try {
    assert.deepEqual((await call("state.get")).gm.slideshows, [{ id: "ss1", name: "Villain reveal", state: "stopped", slides: 3 }]);
    assert.deepEqual(await call("slideshow.control", { journalId: "ss1", op: "play" }), { name: "Villain reveal", state: "playing" });
    await call("slideshow.control", { journalId: "ss1", op: "next" });
    await call("slideshow.control", { journalId: "ss1", op: "stop" });
    assert.deepEqual(calls, ["play", "next", "stop"]);
    await assert.rejects(call("slideshow.control", { journalId: "ss1", op: "rewind" }), /op must be/);
  } finally { game.journal.delete("ss1"); delete game.MonksEnhancedJournal; game.modules.delete("monks-enhanced-journal"); }
});

test("concentration prompt names the spell, but not the bare 'Concentrating' status", async () => {
  const { concentrationName } = await import("../module/scripts/combat.js");
  assert.equal(concentrationName({ concentration: { effects: new Set([{ name: "Bless" }]) } }), "Bless");
  assert.equal(concentrationName({ concentration: { effects: new Set([{ name: "Concentrating" }]) } }), null);
  assert.equal(concentrationName({ effects: [{ name: "Concentration", statuses: new Set(["concentrating"]) }] }), null);
});

test("party HP updates live for a character assigned to a player but not owned by them (rests, damage)", async () => {
  const pc = fake.pc;
  const was = pc.hasPlayerOwner;
  pc.hasPlayerOwner = false;
  try {
    await call("actor.hp", { actorId: "pc1", delta: -5 });
    const upd = await waitFor((m) => (m.topic === "state.diff" || m.topic === "state.patch") && m.data.party, 2000);
    const pushed = upd.data.party.upsert ?? upd.data.party;
    assert.equal(pushed.find((p) => p.id === "pc1").hp[0], pc.system.attributes.hp.value);
  } finally { await call("actor.hp", { actorId: "pc1", delta: 5 }); pc.hasPlayerOwner = was; }
});

test("Item Piles: fill a pile from the deck: search items, add, take out, coins, roll a table into it", async () => {
  fake.mods.itemPiles.active = true;
  try {
    await call("pile.create", { tokenIds: ["tok1"] });
    const r = await call("items.search", { query: "rope" });
    assert.deepEqual(r.results.map((x) => [x.name, x.source]), [["Rope, Hempen", "Items (SRD)"]]);
    assert.equal((await call("items.search", { query: "fireball" })).results.length, 0, "spells aren't loot");
    assert.equal((await call("items.search", { query: "potion" })).results[0].source, "World");

    assert.deepEqual(await call("pile.addItems", { tokenId: "tok1", items: [{ uuid: "Item.potion1", quantity: 3 }, { uuid: "Compendium.dnd5e.items.Item.rope1" }] }), { added: ["3× Potion of Healing", "Rope, Hempen"] });
    await call("pile.addItems", { tokenId: "tok1", items: [{ uuid: "Item.potion1", quantity: 2 }] });
    let pile = (await call("state.get")).selected[0].pile;
    assert.deepEqual(pile.items.map((i) => [i.name, i.qty]), [["Potion of Healing", 5], ["Rope, Hempen", 1]], "same item stacks");

    const potion = pile.items[0];
    assert.deepEqual(await call("pile.removeItem", { tokenId: "tok1", itemId: potion.id, quantity: 1 }), { name: "Potion of Healing", removed: 1, left: 4 });
    await call("pile.removeItem", { tokenId: "tok1", itemId: pile.items[1].id });
    await call("pile.coins", { tokenId: "tok1", coins: { gp: 25, sp: 4, xx: -3 } });
    await call("pile.coins", { tokenId: "tok1", coins: { gp: 5 }, remove: true });
    assert.deepEqual(await call("pile.rollTable", { tokenId: "tok1", tableId: "rt1", times: 2 }), { table: "Wild Magic", rolled: 2, added: ["2× Gem"] });
    pile = (await call("state.get")).selected[0].pile;
    assert.deepEqual(pile.items.map((i) => [i.name, i.qty]), [["Potion of Healing", 4], ["Gem", 2]]);
    assert.deepEqual(Object.fromEntries(pile.coins.map((c) => [c.abbr, c.qty])), { PP: 0, GP: 20, SP: 4, CP: 0 });

    await assert.rejects(call("pile.addItems", { tokenId: "tok1", items: [{ uuid: "Item.nope" }] }), /isn't available/);
    await assert.rejects(call("pile.addItems", { tokenId: "tok1", items: [{ uuid: "Item.potion1", quantity: 0 }] }), /quantity/);
    await assert.rejects(call("pile.coins", { tokenId: "tok1", coins: {} }), /at least one/);
    await call("pile.op", { tokenId: "tok1", op: "revert" });
    await assert.rejects(call("pile.addItems", { tokenId: "tok1", items: [{ uuid: "Item.potion1" }] }), /isn't a loot pile/);
  } finally { fake.mods.itemPiles.active = false; fake.pileState.clear(); }
});

test("item search puts the exact name first", async () => {
  fake.mods.itemPiles.active = true;
  const extra = { id: "potion2", uuid: "Item.potion2", documentName: "Item", name: "Potion of Healing (Greater)", img: "", type: "consumable" };
  game.items.set("potion2", extra);
  try {
    const order = (await call("items.search", { query: "potion of healing" })).results.map((x) => x.name);
    assert.deepEqual(order, ["Potion of Healing", "Potion of Healing (Greater)"]);
    game.items.delete("potion1"); game.items.set("potion1", { id: "potion1", uuid: "Item.potion1", documentName: "Item", name: "Potion of Healing", img: "icons/potion.webp", type: "consumable" });
    assert.equal((await call("items.search", { query: "potion of healing" })).results[0].name, "Potion of Healing", "exact first even when listed later");
  } finally { game.items.delete("potion2"); fake.mods.itemPiles.active = false; }
});

test("debug.info: versions, modules, scene counts, party source and recent failures (for the debug report)", async () => {
  await assert.rejects(call("door.set", { wallId: "nope", state: "open" }));
  const d = await call("debug.info");
  assert.equal(d.system.id, "dnd5e");
  assert.ok(Array.isArray(d.modules) && d.modules.some((m) => m.startsWith("foundry-touch-deck@")));
  assert.equal(typeof d.scene.tokens, "number");
  assert.match(d.party.source, /assigned|fallback|chosen|owned/);
  const f = d.failures.at(-1);
  assert.equal(f.action, "door.set");
  assert.ok(f.code);
  assert.ok(!JSON.stringify(d).match(/secret|session/i), "no secrets in the report");
});

test("party.set: the GM's chosen party wins over assigned characters, survives scene changes, and can be cleared", async () => {
  const npcPc = { id: "pc2", name: "Hired Sword", type: "character", img: "", hasPlayerOwner: false, system: fake.pc.system, items: [], statuses: new Set() };
  game.actors.set("pc2", npcPc);
  try {
    let s = await call("state.get");
    assert.deepEqual(s.party.map((p) => p.id), ["pc1"], "assigned character by default");
    const inspect = await call("setup.inspect");
    assert.equal(inspect.partySource, "assigned");
    assert.deepEqual(inspect.characters.map((c) => [c.name, c.inParty, c.player]), [["Seraphine", true, "Alex"], ["Hired Sword", false, null]]);
    assert.deepEqual(await call("party.set", { actorIds: ["pc2", "pc1"] }), { party: ["Hired Sword", "Seraphine"], source: "chosen" });
    s = await call("state.get");
    assert.deepEqual(s.party.map((p) => p.id), ["pc2", "pc1"]);
    await assert.rejects(call("party.set", { actorIds: ["ghost"] }), /isn't in this world/);
    await call("party.set", { actorIds: [] });
    assert.deepEqual((await call("state.get")).party.map((p) => p.id), ["pc1"], "cleared: back to assigned");
  } finally { game.actors.delete("pc2"); await call("party.set", { actorIds: [] }).catch(() => {}); }
});

test("setup.inspect lists known modules with their state, JB2A groups only with JB2A, Token FX presets", async () => {
  const d = await call("setup.inspect");
  assert.equal(d.world.title, "Test World");
  assert.ok(d.modules.some((m) => m.id === "sequencer"));
  assert.equal(d.jb2a, null, "no JB2A in the fake world");
  assert.equal(d.tmfxPresets, null);
});

test("fix pass: Dmg/Heal on the selected token can be undone; hidden tokens roll GM-only; party roll explains failures", async () => {
  const gob = fake.tokenActor;
  gob.system.attributes.hp.value = 21;
  const d = await call("actor.hp", { tokenId: "tok1", delta: -5 });
  assert.equal(gob.system.attributes.hp.value, 16);
  assert.ok(d.undoId, "an undo id comes back");
  await call("damage.undo", { undoId: d.undoId });
  assert.equal(gob.system.attributes.hp.value, 21, "Undo put the HP back");

  const { hiddenAwareMode } = await import("../module/scripts/compat.js");
  assert.equal(hiddenAwareMode("public", { document: { hidden: true } }), "gm");
  assert.equal(hiddenAwareMode("blind", { document: { hidden: true } }), "blind");
  assert.equal(hiddenAwareMode("public", { document: { hidden: false } }), "public");

  await assert.rejects(call("party.roll", { actorIds: ["ghost"], kind: "skill", key: "prc" }), /couldn't be found|None of the party/);
});

test("fix pass: the automatic party guess skips props with no hit points", async () => {
  const { partyActors } = await import("../module/scripts/state.js");
  const prop = { id: "prop1", name: "Pantry", type: "character", hasPlayerOwner: true, system: { attributes: { hp: { value: 0, max: 0 } } }, items: [], statuses: new Set() };
  const users = [...game.users.values()];
  const player = users.find((u) => !u.isGM);
  const was = player.character;
  player.character = null;
  game.actors.set("prop1", prop);
  try {
    const names = partyActors().map((a) => a.name);
    assert.ok(!names.includes("Pantry"), names.join(","));
  } finally { player.character = was; game.actors.delete("prop1"); }
});

test("party.request asks each online owner to roll, and only that player's answer comes back to the deck", async () => {
  game.socket.sent.length = 0;
  const r = await call("party.request", { actorIds: ["pc1"], kind: "skill", key: "prc", label: "Perception" });
  assert.equal(r.results.length, 1);
  assert.deepEqual({ ...r.results[0] }, { actorId: "pc1", name: "Seraphine", player: "Alex", waiting: true });
  const [ev, msg] = game.socket.sent.find((x) => x[1]?.type === "rollRequest");
  assert.equal(ev, "module.foundry-touch-deck");
  assert.equal(msg.to, "u1");
  assert.equal(msg.requestId, r.requestId);
  const deliver = (m) => { for (const fn of game.socket.handlers["module.foundry-touch-deck"] ?? []) fn(m); };
  // Someone else answering for Seraphine is ignored.
  deliver({ type: "rollResult", requestId: r.requestId, actorId: "pc1", userId: "intruder", to: game.user.id, total: 30 });
  deliver({ type: "rollResult", requestId: r.requestId, actorId: "pc1", userId: "u1", to: game.user.id, total: 15 });
  const evt = await waitFor((m) => m.kind === "evt" && m.topic === "party.rollResult");
  assert.equal(evt.data.total, 15);
  assert.equal(evt.data.name, "Seraphine");
  // Answered once: a repeat is ignored.
  deliver({ type: "rollResult", requestId: r.requestId, actorId: "pc1", userId: "u1", to: game.user.id, total: 20 });
  await assert.rejects(waitFor((m) => m.kind === "evt" && m.topic === "party.rollResult", 200));
});

test("Use on an ability waiting for its recharge says so (and offers the roll) instead of doing nothing", async () => {
  const item = fake.tokenActor.items.get("w1");
  const was = item.system.uses;
  item.system.uses = { max: 1, value: 0, spent: 1, recovery: [{ period: "recharge", formula: "5" }] };
  try {
    await assert.rejects(call("roll.attack", { tokenId: "tok1", attackId: "w1:a1", part: "use" }), (e) => e.code === "RECHARGING" && /recharged \(5–6\)/.test(e.message));
    // An activity that doesn't spend the item's uses isn't blocked by them.
    const act = item.system.activities.get("a1");
    const had = { c: act.consumption, use: act.use };
    act.consumption = { targets: [] };
    act.use = async () => ({ message: { id: "m" } });
    try { assert.equal((await call("roll.attack", { tokenId: "tok1", attackId: "w1:a1", part: "use" })).ok, true); }
    finally { act.consumption = had.c; act.use = had.use; }
  } finally { item.system.uses = was; }
});

test("sense markers like vision-5e's 'magical' are not shown as conditions", async () => {
  fake.tokenActor.statuses.add("magical");
  try {
    const s = await call("state.get");
    const t = s.selected.find((x) => x.tokenId === "tok1") ?? s.selected[0];
    assert.ok(!t.conditions.some((c) => c.id === "magical"));
  } finally { fake.tokenActor.statuses.delete("magical"); }
});
