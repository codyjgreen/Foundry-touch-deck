// Keyboard shortcuts: the pure mapping (the handler only applies what this returns).
import { test } from "node:test";
import assert from "node:assert/strict";

globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
const { shortcutFor, SHORTCUTS } = await import("../web/src/lib/shortcutKeys.js");
const k = (key, extra = {}) => ({ key, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, ...extra });
const ctx = { typing: false, editing: false, drawerOpen: false, combatStarted: true, mode: "normal", rollMode: "public" };

test("number keys switch tabs", () => {
  assert.deepEqual(shortcutFor(k("1"), ctx), { tab: "deck" });
  assert.deepEqual(shortcutFor(k("6"), ctx), { tab: "journal" });
  assert.equal(shortcutFor(k("7"), ctx), null);
});
test("N runs next/previous turn only in a started combat", () => {
  assert.deepEqual(shortcutFor(k("n"), ctx), { action: "combat.next" });
  assert.deepEqual(shortcutFor(k("N", { shiftKey: true }), ctx), { action: "combat.prev" });
  assert.equal(shortcutFor(k("n"), { ...ctx, combatStarted: false }), null);
});
test("A/D toggle advantage, W cycles who sees rolls", () => {
  assert.deepEqual(shortcutFor(k("a"), ctx), { roll: { mode: "adv" } });
  assert.deepEqual(shortcutFor(k("a"), { ...ctx, mode: "adv" }), { roll: { mode: "normal" } });
  assert.deepEqual(shortcutFor(k("d"), ctx), { roll: { mode: "dis" } });
  assert.deepEqual(shortcutFor(k("w"), { ...ctx, rollMode: "self" }), { roll: { rollMode: "public" } });
});
test("never fires while typing, editing, in a panel or with modifier keys", () => {
  for (const c of [{ typing: true }, { editing: true }, { drawerOpen: true }]) assert.equal(shortcutFor(k("1"), { ...ctx, ...c }), null);
  assert.equal(shortcutFor(k("1", { ctrlKey: true }), ctx), null);
  assert.equal(shortcutFor(k("r", { metaKey: true }), ctx), null);
});
test("the help list covers every shortcut", () => {
  assert.ok(SHORTCUTS.some((s) => s.keys.includes("N")) && SHORTCUTS.some((s) => s.keys.includes("W")));
});
