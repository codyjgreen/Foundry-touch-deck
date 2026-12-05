// The installed edition must ship the same relay as the portable one: same version, same runtime dependencies.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { execFileSync } from "node:child_process";

const read = (p) => JSON.parse(fs.readFileSync(new URL(p, import.meta.url), "utf8"));

test("desktop app version and relay dependencies match the release", () => {
  const desk = read("../desktop/package.json");
  assert.equal(desk.version, read("../module/module.json").version, "run: npm run sync (in desktop/)");
  for (const [name, range] of Object.entries(read("../relay/package.json").dependencies)) {
    if (name === "qrcode-terminal") continue;
    assert.equal(desk.dependencies[name], range, `desktop is missing relay dependency ${name}`);
  }
  assert.ok(desk.dependencies["electron-updater"]);
});

test("desktop main process and window scripts parse", () => {
  for (const f of ["../desktop/main.mjs", "../desktop/ui/ui.js", "../desktop/ui/preload.cjs", "../desktop/scripts/sync.mjs"]) {
    execFileSync(process.execPath, ["--check", new URL(f, import.meta.url).pathname.replace(/^\/([A-Z]:)/, "$1")]);
  }
});

test("the window's buttons all exist in the page", () => {
  const html = fs.readFileSync(new URL("../desktop/ui/index.html", import.meta.url), "utf8");
  const js = fs.readFileSync(new URL("../desktop/ui/ui.js", import.meta.url), "utf8");
  for (const [, id] of js.matchAll(/\$\("([a-zA-Z0-9]+)"\)/g)) assert.match(html, new RegExp(`id="${id}"`), `#${id}`);
});
