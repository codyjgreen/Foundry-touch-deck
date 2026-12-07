// Starts what the visual tests look at: the real relay plus the demo bridge (the real module code on
// a fake Foundry world). Each gets its own temporary data folder copied from test/visual/fixture, so
// nothing on this computer is read or changed. Playwright runs this as its web server and stops it
// when the tests end; Ctrl+C does the same by hand.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import http from "node:http";
import { spawn } from "node:child_process";
import { HERE, ROOT, PORT, NOW } from "./shared.mjs";

// A test runner may stop this process without warning (always, on Windows), so folders left by
// earlier runs are cleared here. Only one run uses the port at a time, so they are never in use.
for (const name of fs.readdirSync(os.tmpdir())) {
  if (name.startsWith("ftd-visual-")) try { fs.rmSync(path.join(os.tmpdir(), name), { recursive: true, force: true }); } catch { /* not ours to remove */ }
}
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ftd-visual-"));
const dataDir = (name) => {
  const dir = path.join(tmp, name);
  fs.cpSync(process.env.FTD_VISUAL_FIXTURE ?? path.join(HERE, "fixture"), dir, { recursive: true });
  const file = path.join(dir, "config.json");
  fs.writeFileSync(file, JSON.stringify({ ...JSON.parse(fs.readFileSync(file, "utf8")), port: PORT }, null, 2));
  return dir;
};

const children = [];
const run = (script, dir) => {
  const child = spawn(process.execPath, ["--import", "./test/visual/freeze-time.mjs", script], {
    cwd: ROOT,
    stdio: "inherit",
    env: { ...process.env, FTD_DATA_DIR: dir, FTD_NO_QR: "1", FTD_VISUAL_NOW: String(NOW), FTD_PORT: "", FTD_PIN: "", FTD_BRIDGE_SECRET: "", TZ: "UTC" },
  });
  child.on("exit", (code) => { if (!stopping) { console.error(`${script} stopped (code ${code})`); stop(1); } });
  children.push(child);
};

let stopping = false;
function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  for (const c of children) { try { c.kill(); } catch { /* already gone */ } }
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* the OS clears its temp folder */ }
  process.exit(code);
}
for (const sig of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(sig, () => stop(0));

const up = () => new Promise((resolve) => {
  const req = http.get({ host: "127.0.0.1", port: PORT, path: "/", timeout: 1000 }, (res) => { res.resume(); resolve(res.statusCode === 200); });
  req.on("error", () => resolve(false));
  req.on("timeout", () => { req.destroy(); resolve(false); });
});

if (!fs.existsSync(path.join(ROOT, "relay", "public", "index.html"))) {
  console.error("relay/public is missing: run `npm run build` first (npm run test:visual does it for you).");
  process.exit(1);
}
run("relay/src/server.js", dataDir("relay"));
for (let i = 0; i < 100 && !(await up()); i++) await new Promise((r) => setTimeout(r, 200));
if (!(await up())) { console.error(`The relay did not start on port ${PORT}.`); stop(1); }
// The bridge reads the port and secret from its own copy of the fixture.
run(process.env.FTD_VISUAL_BRIDGE ?? "scripts/demo-bridge.mjs", `${dataDir("bridge").split(path.sep).join("/")}/`);
