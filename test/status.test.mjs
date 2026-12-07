// The status page: why keys say Missing, and version mismatches.
import { test } from "node:test";
import assert from "node:assert/strict";
import { missingReason, keyProblems, versionNotes } from "../web/src/lib/status.js";

const s = { scene: { name: "Goblin Cave" }, capabilities: { fxmaster: false, sequencer: true } };

test("a reason in words for each kind of missing key; keys needing an inactive module are flagged too", () => {
  assert.match(missingReason({ action: "light.group", params: { group: "Alarm" } }, s, { missing: true }), /No lights in the group “Alarm” on “Goblin Cave”/);
  assert.match(missingReason({ action: "light.group", params: { group: "Hall", kind: "area" } }, s, { missing: true }), /the area “Hall”/);
  assert.match(missingReason({ action: "macro.execute", params: { name: "Boom" } }, s, { missing: true }), /macro “Boom” isn't in this world/);
  assert.match(missingReason({ action: "weather.toggle", params: { name: "rain" } }, s, {}), /Needs FXMaster/);
  assert.equal(missingReason({ action: "fx.play", params: {} }, s, {}), null, "Sequencer is active");
  assert.equal(missingReason({ action: "door.set", params: {} }, s, { missing: false }), null);
});

test("keyProblems walks every page and the bottom bar", () => {
  const doc = { pages: [{ name: "Main", buttons: [{ id: "a", label: "Alarm", action: "light.group", params: { group: "Alarm" } }, { id: "b", label: "Ok", action: "combat.next" }] }],
    hotbar: [{ id: "c", label: "Rain", action: "weather.toggle", params: { name: "rain" } }] };
  const live = (b) => ({ missing: b.id === "a" });
  assert.deepEqual(keyProblems(doc, s, live).map((x) => [x.where, x.label]), [["Main", "Alarm"], ["Bottom bar", "Rain"]]);
});

test("version notes only when the release numbers differ", () => {
  assert.deepEqual(versionNotes({ app: "0.10.0", relay: "0.10.0", module: "0.10.0" }), []);
  assert.deepEqual(versionNotes({ app: "0.10.0", relay: null, module: null }), []);
  const n = versionNotes({ app: "0.10.0", relay: "0.10.0", module: "0.9.1" });
  assert.equal(n.length, 1);
  assert.match(n[0], /module is 0.9.1 and the deck is 0.10.0/);
});

test("a page linked only to scenes this world doesn't have came from another world: its keys aren't counted", () => {
  // A layout shared by two worlds before each world had its own: Varnhold's music is Kingmaker's.
  const playlist = (name) => ({ id: name, label: name, action: "audio.playlist", params: { name } });
  const doc = { pages: [
    { name: "Varnhold", scenes: ["kingmaker-scene"], buttons: [playlist("A Familiar House"), playlist("A Shrine to Torag")] },
    { name: "Briefing", scenes: ["here"], buttons: [playlist("Briefing music")] },
    { name: "Music", buttons: [playlist("Gone")] },
  ] };
  const world = { ...s, scene: { id: "elsewhere", name: "Office" }, scenes: [{ id: "here", name: "Briefing room" }, { id: "elsewhere", name: "Office" }] };
  assert.deepEqual(keyProblems(doc, world, () => ({ missing: true })).map((x) => x.label), ["Briefing music", "Gone"]);
  // Without the scene list (older module) nothing is skipped.
  assert.equal(keyProblems(doc, { ...world, scenes: undefined }, () => ({ missing: true })).length, 4);
});
