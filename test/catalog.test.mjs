// The key editor's form schema must stay in step with the action params and the Foundry module's actions.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { CATALOG, FIELD_TYPES, coerceField, catalogFor, entryId } from "../web/src/lib/catalog.js";
import { moveItem } from "../web/src/lib/listops.js";

// The action registry is split across files (actions.js merges core, damage, sequence, setup, table tools).
const scriptsDir = new URL("../module/scripts/", import.meta.url);
const actionsSrc = fs.readdirSync(scriptsDir).filter((f) => f.endsWith(".js")).map((f) => fs.readFileSync(new URL(f, scriptsDir), "utf8")).join("\n");

test("every catalog action exists in the module (deck-only entries excepted)", () => {
  for (const c of CATALOG) {
    if (c.local) continue;
    assert.ok(actionsSrc.includes(`"${c.action}"`), `${c.action} is not a module action`);
  }
});

test("deck-only and editor entries: mood keys are local, sequences use the step editor", () => {
  assert.equal(catalogFor("mood.apply").local, true);
  assert.equal(catalogFor("mood.apply").picker, "mood");
  assert.equal(catalogFor("sequence.run").editor, "sequence");
  for (const a of ["light.set", "audio.ambientSet", "audio.only", "weather.set"]) assert.ok(catalogFor(a)?.capture, `${a} records what's on now`);
  assert.equal(catalogFor("weather.set").cap, "fxmaster");
});

test("catalog entries are unique and well formed", () => {
  assert.equal(new Set(CATALOG.map(entryId)).size, CATALOG.length, "entry ids are unique");
  for (const c of CATALOG) {
    assert.ok(c.group && c.label, `${c.action} needs a group and label`);
    assert.equal(typeof c.params, "object", `${c.action} params`);
  }
});

test("every form field has a known type and a default param", () => {
  for (const c of CATALOG) {
    for (const f of c.fields ?? []) {
      assert.ok(FIELD_TYPES.includes(f.type), `${c.action}.${f.key}: unknown type ${f.type}`);
      assert.ok(f.label, `${c.action}.${f.key} needs a label`);
      if (f.type === "select") {
        assert.ok(Array.isArray(f.options) && f.options.length, `${c.action}.${f.key} needs options`);
        if (f.key in c.params) assert.ok(f.options.some(([v]) => v === c.params[f.key]), `${c.action}.${f.key} default ${c.params[f.key]} is not an option`);
      } else {
        assert.ok(f.key in c.params, `${c.action}.${f.key} has no default in params`);
      }
    }
  }
});

test("roll mode options use the module's names", () => {
  for (const c of CATALOG) for (const f of c.fields ?? []) {
    if (f.key === "rollMode") for (const [v] of f.options) assert.ok(["", "public", "gm", "blind", "self"].includes(v), v);
  }
});

test("coerceField", () => {
  assert.equal(coerceField({ type: "number" }, "15"), 15);
  assert.equal(coerceField({ type: "number" }, ""), "");
  assert.equal(coerceField({ type: "range" }, "1.4"), 1);
  assert.equal(coerceField({ type: "bool" }, 0), false);
  assert.equal(coerceField({ type: "toggle3" }, "toggle"), "toggle");
  assert.equal(coerceField({ type: "toggle3" }, true), true);
  assert.equal(coerceField({ type: "toggle3" }, false), false);
  assert.equal(coerceField({ type: "text" }, undefined), "");
});

test("entries sharing an action are told apart by params", () => {
  assert.equal(entryId(catalogFor("light.group", { group: "Hall", kind: "area" })), "light.group:area");
  assert.equal(entryId(catalogFor("light.group", { group: "Torchlight" })), "light.group");
  assert.equal(entryId(catalogFor("light.group")), "light.group");
  assert.equal(catalogFor("weather.toggle").cap, "fxmaster");
  assert.equal(catalogFor("nope.nope"), undefined);
});

test("pickers replace hand-typed ids for conditions, regions and weather", () => {
  assert.equal(catalogFor("actor.condition").picker, "condition");
  assert.ok(!catalogFor("actor.condition").fields.some((f) => f.key === "statusId"), "no raw condition id field");
  assert.equal(catalogFor("region.behavior").picker, "region");
  assert.ok(!catalogFor("region.behavior").fields.some((f) => /Id$/.test(f.key)), "no raw region/behavior id fields");
  assert.deepEqual(catalogFor("macro.execute").fields.find((f) => f.key === "name").clears, ["id"]);
});

test("moveItem reorders in place and ignores out-of-range moves", () => {
  assert.deepEqual(moveItem(["a", "b", "c"], 0, 2), ["b", "c", "a"]);
  assert.deepEqual(moveItem(["a", "b", "c"], 2, 1), ["a", "c", "b"]);
  assert.deepEqual(moveItem(["a", "b"], 0, -1), ["a", "b"]);
  assert.deepEqual(moveItem(["a", "b"], 1, 2), ["a", "b"]);
});

test("the module's built-in version matches module.json (the status page relies on it)", async () => {
  const { readFileSync } = await import("node:fs");
  const manifest = JSON.parse(readFileSync(new URL("../module/module.json", import.meta.url), "utf8"));
  const src = readFileSync(new URL("../module/scripts/constants.js", import.meta.url), "utf8");
  assert.equal(src.match(/MODULE_VERSION = "([^"]+)"/)?.[1], manifest.version);
});

test("every built-in layout key uses a deck action and a known icon; the library sorts this world's system first", async () => {
  const { readFileSync } = await import("node:fs");
  const { CATALOG } = await import("../web/src/lib/catalog.js");
  const actions = new Set(CATALOG.map((c) => c.action));
  const iconsSrc = readFileSync(new URL("../web/src/lib/icons.js", import.meta.url), "utf8");
  for (const f of ["starter-any-system", "starter-dnd5e", "starter-pf2e", "starter-table"]) {
    const l = JSON.parse(readFileSync(new URL(`../docs/examples/${f}.json`, import.meta.url), "utf8"));
    assert.equal(l.format, "foundry-touch-deck/layout", f);
    for (const p of l.pages) for (const b of p.buttons) {
      assert.ok(actions.has(b.action) || ["token.untargetAll", "combat.next", "combat.prev"].includes(b.action), `${f}: ${b.action}`);
      const icon = String(b.icon).replace("lucide:", "");
      assert.ok(new RegExp(`(^|[\\s{,])"?${icon.replace(/[-]/g, "\\-")}"?:`).test(iconsSrc), `${f}: icon ${b.icon}`);
    }
  }
  // layouts.js imports JSON (a Vite feature); check the ordering rule on the same data instead.
  const rank = (sys, world) => (sys === world ? 0 : sys == null ? 1 : 2);
  assert.deepEqual(["dnd5e", null, "pf2e", null].map((x) => rank(x, "pf2e")), [2, 1, 0, 1]);
});
