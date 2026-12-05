// Theme packs: every pack, both modes, meets WCAG AA for the pairs the UI actually uses; custom accents too.
import { test } from "node:test";
import assert from "node:assert/strict";
import { PACKS, tokensFor, contrast, ACCENTS, previewColors, fontVars } from "../web/src/lib/themes.js";

const PAIRS = [
  ["--ink", "--leaf", 4.5], ["--ink", "--leaf-2", 4.5], ["--ink", "--leaf-3", 4.5], ["--ink", "--ground", 4.5],
  ["--ink-2", "--leaf", 4.5], ["--ink-2", "--leaf-3", 4.5], ["--ink-3", "--leaf", 4.5], ["--ink-3", "--leaf-2", 4.5],
  ["--ox-ink", "--ox", 4.5], ["--brass-ink", "--brass", 4.5], ["--brass-text", "--leaf", 4.5],
  ["--ok", "--leaf", 4.5], ["--bad", "--leaf", 4.5], ["--warn", "--leaf", 4.5], ["--magic", "--leaf", 4.5], ["--info", "--leaf", 4.5],
  ["--rule-strong", "--leaf", 3], ["--leaf", "--ink", 4.5], // section bars: leaf text on an ink bar
];
const WHITE_ON = ["--ok-fill", "--bad-fill", "--magic-fill", "--info-fill"];

for (const pack of PACKS.filter((p) => p.id !== "gm")) {
  for (const mode of ["dark", "light"]) {
    test(`${pack.name} (${mode}) meets AA`, () => {
      const t = tokensFor(pack.id, mode);
      for (const [fg, bg, min] of PAIRS) assert.ok(contrast(t[fg], t[bg]) >= min, `${fg} on ${bg}: ${contrast(t[fg], t[bg]).toFixed(2)} < ${min} (${t[fg]} on ${t[bg]})`);
      for (const k of WHITE_ON) assert.ok(contrast("#ffffff", t[k]) >= 4.5, `white on ${k}: ${contrast("#ffffff", t[k]).toFixed(2)}`);
    });
  }
}

test("any custom accent gets readable ink, in every pack and mode (built-in included)", () => {
  for (const pack of PACKS) for (const mode of ["dark", "light"]) for (const a of [...ACCENTS, "#ffff00", "#00ffff", "#111111", "#ffffff"]) {
    const t = tokensFor(pack.id, mode, a);
    assert.ok(contrast(t["--ox-ink"], t["--ox"]) >= 4.5, `${pack.id}/${mode}/${a}: ${t["--ox-ink"]} on ${t["--ox"]}`);
  }
});

test("built-in GM Screen sets nothing (styles.css stays the source); previews exist for every pack", () => {
  assert.deepEqual(tokensFor("gm", "dark"), {});
  for (const p of PACKS) for (const mode of ["dark", "light"]) { const c = previewColors(p.id, mode); assert.ok(c.leaf && c.ink && c.accent && c.live, p.id); }
  assert.deepEqual(fontVars(PACKS[0]), {});
  assert.match(fontVars(PACKS.find((p) => p.id === "neon"))["--font-num"], /JetBrains Mono/);
  assert.match(fontVars(PACKS.find((p) => p.id === "gothic"))["--font-num"], /Barlow Condensed/, "decorative display fonts don't carry numbers");
});
