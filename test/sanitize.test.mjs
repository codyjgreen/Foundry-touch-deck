// The deck renders Foundry HTML (journals, biographies) that players can write. None of these
// payloads may survive sanitizing. Runs the real web/src/lib/sanitize.js inside jsdom.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(new URL("../web/package.json", import.meta.url));
const { JSDOM } = require("jsdom");
const dom = new JSDOM("<!doctype html><body></body>", { url: "http://127.0.0.1:30500/" });
Object.assign(globalThis, { window: dom.window, document: dom.window.document, DOMParser: dom.window.DOMParser });
const { sanitizeHtml } = await import("../web/src/lib/sanitize.js");

const PAYLOADS = [
  `<img src=x onerror="alert(1)">`,
  `<a href="javascript:alert(1)">x</a>`,
  `<a href="java&#9;script:alert(1)">tab-obfuscated</a>`,
  `<a href="&#106;avascript:alert(1)">entity</a>`,
  `<script>alert(1)</script>`,
  `<svg><script>alert(1)</script></svg>`,
  `<svg><animate attributeName="href" to="javascript:alert(1)"/></svg>`,
  `<math><mtext><table><mglyph><style><img src=x onerror=alert(1)>`,
  `<iframe src="https://evil.example"></iframe>`,
  `<form action="https://evil.example"><button>go</button></form>`,
  `<div style="background:url(javascript:alert(1))">x</div>`,
  `<noscript><p title="</noscript><img src=x onerror=alert(1)>">`,
  `<object data="javascript:alert(1)"></object>`,
  `<base href="https://evil.example/">`,
];

test("hostile journal HTML is neutralised", () => {
  for (const p of PAYLOADS) {
    const out = sanitizeHtml(p).toLowerCase();
    assert.doesNotMatch(out, /<script|onerror|onload|javascript:|<iframe|<form|<object|<base|<svg|<math/, `survived: ${p}\n→ ${out}`);
  }
});

test("normal Foundry content survives", () => {
  const html = `<h2>Room 4</h2><p>The <strong>krakolich</strong> waits. <a class="inline-roll roll" data-formula="1d20+5" data-mode="roll"><i class="fas fa-dice-d20"></i> 1d20+5</a></p>
    <a class="content-link" data-uuid="JournalEntry.abc" data-type="JournalEntry">Lore</a><img src="https://assets.forge-vtt.com/x/map.webp"><table><tr><td>1</td></tr></table>`;
  const out = sanitizeHtml(html);
  assert.match(out, /data-formula="1d20\+5"/);
  assert.match(out, /data-uuid="JournalEntry.abc"/);
  assert.match(out, /<table>/);
  assert.match(out, /src="\/img\?w=\d+&amp;u=https%3A%2F%2Fassets\.forge-vtt\.com/, "images routed through the thumbnail cache");
});
