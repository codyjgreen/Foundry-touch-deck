// Layout validation: moods and per-scene page links must be well formed before they reach decks.json.
import { test } from "node:test";
import assert from "node:assert/strict";
import { validDecks, DEFAULT_DECKS } from "../src/decks.js";

const base = () => structuredClone(DEFAULT_DECKS);

test("the default layout and a layout with moods and scene links are valid", () => {
  assert.equal(validDecks(base()), true);
  const d = base();
  d.pages[0].scenes = ["scene1", "scene2"];
  d.pages[0].sceneNames = ["Goblin Cave"];
  d.moods = [{ id: "m1", name: "Night", darkness: 0.9, lightsOn: null, audio: null }, { id: "m2", name: "Day" }];
  assert.equal(validDecks(d), true);
});

test("moods must be a list of objects with a unique string id and a name", () => {
  for (const moods of [{}, "Night", [null], [{ id: "m1" }], [{ name: "No id" }], [{ id: 5, name: "x" }], [{ id: "a", name: "x" }, { id: "a", name: "y" }]]) {
    const d = base();
    d.moods = moods;
    assert.equal(validDecks(d), false, JSON.stringify(moods));
  }
});

test("pages[].scenes must be a list of scene id strings", () => {
  for (const scenes of ["scene1", [1, 2], [null], { id: "x" }]) {
    const d = base();
    d.pages[0].scenes = scenes;
    assert.equal(validDecks(d), false, JSON.stringify(scenes));
  }
});

test("basic shape: pages and hotbar arrays", () => {
  assert.equal(validDecks(null), false);
  assert.equal(validDecks({ pages: "x" }), false);
  assert.equal(validDecks({ pages: [], hotbar: {} }), false);
  assert.equal(validDecks({ pages: [null] }), false);
  assert.equal(validDecks({ pages: [] }), true, "hotbar is optional");
});

test("setup wizard fields: hideOffScene, source and doc.setup are accepted when well formed", () => {
  const d = base();
  d.pages.push({ id: "p2", name: "Goblin Cave", buttons: [], scenes: ["scene1"], sceneNames: ["Goblin Cave"], hideOffScene: true, source: { kind: "suggested", id: "scene:scene1" } });
  d.pages[0].source = { kind: "scene", sceneId: "scene1" };
  d.setup = { done: true, at: 1733390000000 };
  assert.equal(validDecks(d), true);
  assert.equal(validDecks({ ...base(), setup: { done: false } }), true, "at is optional");
});

test("setup wizard fields are rejected when malformed", () => {
  for (const patch of [{ hideOffScene: "yes" }, { hideOffScene: 1 }, { source: "suggested" }, { source: { id: "music" } }, { source: [] }]) {
    const d = base();
    Object.assign(d.pages[0], patch);
    assert.equal(validDecks(d), false, JSON.stringify(patch));
  }
  for (const setup of ["done", [], { at: 1 }, { done: "true" }, { done: true, at: "now" }]) {
    assert.equal(validDecks({ ...base(), setup }), false, JSON.stringify(setup));
  }
});

test("profiles: a list of {id, name} with unique ids; pages[].profiles a list of strings", () => {
  const d = base();
  d.profiles = [{ id: "ipad", name: "iPad" }, { id: "laptop", name: "Laptop" }];
  d.pages[0].profiles = ["ipad"];
  assert.equal(validDecks(d), true);
  for (const profiles of [{}, [{ id: "a" }], [{ id: "a", name: "A" }, { id: "a", name: "B" }], ["ipad"]]) assert.equal(validDecks({ ...base(), profiles }), false, JSON.stringify(profiles));
  const e = base(); e.pages[0].profiles = "ipad";
  assert.equal(validDecks(e), false);
});

test("theme: an optional deck-wide look { pack, accent? } with a #rrggbb accent", () => {
  assert.equal(validDecks({ ...base(), theme: { pack: "parchment" } }), true);
  assert.equal(validDecks({ ...base(), theme: { pack: "neon", accent: "#22d3ee" } }), true);
  for (const theme of [{}, { pack: 3 }, { pack: "x", accent: "red" }, "neon"]) assert.equal(validDecks({ ...base(), theme }), false, JSON.stringify(theme));
});

test("page ids are unique and every key is an object", () => {
  const dup = base(); dup.pages = [{ id: "a", name: "A", buttons: [] }, { id: "a", name: "B", buttons: [] }];
  assert.equal(validDecks(dup), false, "duplicate page ids");
  const nullKey = base(); nullKey.pages = [{ id: "a", name: "A", buttons: [null] }];
  assert.equal(validDecks(nullKey), false, "null key");
  const badHot = base(); badHot.hotbar = ["x"];
  assert.equal(validDecks(badHot), false, "string in hotbar");
  const dupKey = base(); dupKey.pages = [{ id: "a", name: "A", buttons: [{ id: "k", action: "x" }, { id: "k", action: "y" }] }];
  assert.equal(validDecks(dupKey), false, "duplicate key ids on a page");
  const numName = base(); numName.pages = [{ id: "a", name: 5, buttons: [] }];
  assert.equal(validDecks(numName), false, "page name must be a string");
  const sameIdTwoPages = base(); sameIdTwoPages.pages = [{ id: "a", name: "A", buttons: [{ id: "k" }] }, { id: "b", name: "B", buttons: [{ id: "k" }] }];
  assert.equal(validDecks(sameIdTwoPages), true, "the same key id on different pages is fine");
});

// ---- One layout per world ----
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createDeckStore } from "../src/decks.js";

const tmpStore = () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ftd-decks-"));
  return { dir, store: createDeckStore(dir) };
};
const withKey = (doc, label) => ({ ...doc, pages: [{ id: "p", name: label, buttons: [{ id: "k", label, action: "macro.run", params: {} }] }] });

test("each world keeps its own layout; a new world starts from the starter layout", () => {
  const { store } = tmpStore();
  const a = store.load("academics", { title: "Academics" });
  assert.equal(a.world, "academics");
  store.save(withKey(a, "Academics key"), a.rev, "academics", "Academics");
  const k = store.load("kingmaker", { title: "Kingmaker" });
  assert.deepEqual(k.pages, DEFAULT_DECKS.pages, "nothing from Academics");
  assert.equal(k.setup, undefined, "so the deck offers to set it up");
  assert.equal(store.load("academics").pages[0].name, "Academics key");
  assert.deepEqual(store.list().map((w) => [w.world, w.title, w.keys]), [["academics", "Academics", 1]], "only saved worlds are listed");
  assert.equal(store.peek("academics").pages[0].name, "Academics key");
});

test("the old single layout becomes the layout of the world it was first set up in, and is kept as a backup", () => {
  const { dir, store } = tmpStore();
  fs.writeFileSync(path.join(dir, "decks.json"), JSON.stringify({ ...withKey(base(), "Old"), setup: { done: true, worlds: ["academics", "kingmaker"] } }));
  assert.equal(store.load(null).pages[0].name, "Old", "before Foundry connects, the old layout shows");
  assert.deepEqual(store.load("kingmaker", { title: "Kingmaker" }).pages, DEFAULT_DECKS.pages, "another world starts fresh");
  assert.ok(!fs.existsSync(path.join(dir, "decks.json")) && fs.existsSync(path.join(dir, "decks.before-worlds.json")));
  assert.deepEqual(store.list().map((w) => w.world), ["academics"], "and can copy it");
  assert.equal(store.load("academics", { title: "Academics" }).pages[0].name, "Old");
  assert.deepEqual(store.list().map((w) => w.title), ["Academics"], "its title is saved once the world connects");
});

test("an old layout that was never set up goes to the first world that connects", () => {
  const { dir, store } = tmpStore();
  fs.writeFileSync(path.join(dir, "decks.json"), JSON.stringify(withKey(base(), "Old")));
  assert.equal(store.load("kingmaker").pages[0].name, "Old");
  assert.deepEqual(store.load("academics").pages, DEFAULT_DECKS.pages);
});

test("a layout saved under the world's title (older module) moves to the world id", () => {
  const { store } = tmpStore();
  const t = store.load("My World!");
  store.save(withKey(t, "Mine"), t.rev, "My World!");
  assert.equal(store.load("my-world", { title: "My World!", aliases: ["My World!"] }).pages[0].name, "Mine");
  assert.equal(store.load("My World!").pages[0].name, "Main", "moved, not copied");
});

test("the current world is remembered; odd world names can't escape the folder", () => {
  const { dir, store } = tmpStore();
  assert.equal(store.current(), null);
  store.setCurrent("kingmaker", "Kingmaker");
  assert.deepEqual(store.current(), { world: "kingmaker", title: "Kingmaker" });
  const d = store.load("../../evil");
  store.save(d, d.rev, "../../evil");
  assert.ok(fs.readdirSync(path.join(dir, "worlds")).some((n) => n.startsWith("______evil-")));
  assert.equal(validDecks({ ...base(), world: 5 }), false);
});
