// The key editor's form schema must stay in step with the action params and the Foundry module's actions.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { CATALOG, FIELD_TYPES, coerceField } from "../web/src/lib/catalog.js";

const actionsSrc = fs.readFileSync(new URL("../module/scripts/actions.js", import.meta.url), "utf8");

test("every catalog action exists in the module", () => {
  for (const c of CATALOG) assert.ok(actionsSrc.includes(`"${c.action}"`), `${c.action} is not a module action`);
});

test("catalog entries are unique and well formed", () => {
  assert.equal(new Set(CATALOG.map((c) => c.action)).size, CATALOG.length);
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
