// Builds click-to-run "portable" relays: a ZIP with its own Node.js, the relay, the built deck and
// the Foundry module. Nothing to install: extract, double-click "Start Foundry Touch Deck".
//
// Usage: node scripts/build-portable.mjs [win-x64 mac-arm64 mac-x64 linux-x64 ...]   (default: all)
// Output: dist/portable/foundry-touch-deck-<target>.zip
//
// Settings, PIN and deck layouts live in the user's profile (not the extracted folder), so a new
// version can be extracted anywhere and keeps everything:
//   Windows %APPDATA%\FoundryTouchDeck · macOS ~/Library/Application Support/FoundryTouchDeck · Linux ~/.config/foundry-touch-deck
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { execFileSync } from "node:child_process";

const NODE_MAJOR = 22;
const TARGETS = {
  "win-x64": { os: "win32", cpu: "x64", node: "win-x64", archive: "zip" },
  "mac-arm64": { os: "darwin", cpu: "arm64", node: "darwin-arm64", archive: "tar.gz" },
  "mac-x64": { os: "darwin", cpu: "x64", node: "darwin-x64", archive: "tar.gz" },
  "linux-x64": { os: "linux", cpu: "x64", libc: "glibc", node: "linux-x64", archive: "tar.gz" },
};

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const OUT = path.join(ROOT, "dist", "portable");
const CACHE = path.join(ROOT, "dist", ".cache");
const run = (cmd, args, opts = {}) => execFileSync(cmd, args, { stdio: "inherit", ...opts });

const wanted = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(TARGETS);
for (const t of wanted) if (!TARGETS[t]) throw new Error(`Unknown target "${t}". Use: ${Object.keys(TARGETS).join(", ")}`);

if (!fs.existsSync(path.join(ROOT, "relay", "public", "index.html"))) {
  console.log("Building the deck web app…");
  run("npm", ["run", "build"], { cwd: ROOT });
}

const version = JSON.parse(fs.readFileSync(path.join(ROOT, "module", "module.json"), "utf8")).version;
const relayPkg = JSON.parse(fs.readFileSync(path.join(ROOT, "relay", "package.json"), "utf8"));
const nodeVersion = await latestNode(NODE_MAJOR);
console.log(`Foundry Touch Deck ${version} · bundling Node.js ${nodeVersion}`);
fs.mkdirSync(OUT, { recursive: true });
fs.mkdirSync(CACHE, { recursive: true });

for (const name of wanted) await buildTarget(name, TARGETS[name]);

async function buildTarget(name, t) {
  const top = "Foundry Touch Deck";
  const stage = path.join(OUT, `stage-${name}`);
  const app = path.join(stage, top);
  fs.rmSync(stage, { recursive: true, force: true });
  fs.mkdirSync(path.join(app, "node"), { recursive: true });

  // 1. Node.js binary (official build, checksum-verified)
  const bin = t.os === "win32" ? "node.exe" : "node";
  const nodeBin = await nodeBinary(t, bin);
  fs.copyFileSync(nodeBin, path.join(app, "node", bin));
  fs.chmodSync(path.join(app, "node", bin), 0o755);

  // 2. Relay source, built deck, Foundry module (served at /module/module.json)
  fs.cpSync(path.join(ROOT, "relay", "src"), path.join(app, "relay", "src"), { recursive: true });
  fs.cpSync(path.join(ROOT, "relay", "public"), path.join(app, "relay", "public"), { recursive: true });
  fs.cpSync(path.join(ROOT, "module"), path.join(app, "module"), { recursive: true });
  fs.writeFileSync(path.join(app, "relay", "package.json"), JSON.stringify({
    name: "@ftd/relay", private: true, version, type: "module", main: "src/server.js", dependencies: relayPkg.dependencies,
  }, null, 2));

  // 3. Production dependencies for the *target* platform (sharp ships prebuilt per-OS binaries).
  const npmArgs = ["install", "--omit=dev", "--no-package-lock", "--no-audit", "--no-fund", "--ignore-scripts", `--os=${t.os}`, `--cpu=${t.cpu}`];
  if (t.libc) npmArgs.push(`--libc=${t.libc}`);
  run("npm", npmArgs, { cwd: path.join(app, "relay") });
  const sharpPlat = `sharp-${t.os}-${t.cpu}`;
  if (!fs.existsSync(path.join(app, "relay", "node_modules", "@img", sharpPlat))) throw new Error(`${name}: @img/${sharpPlat} missing`);

  // 4. Launchers
  if (t.os === "win32") {
    fs.writeFileSync(path.join(app, "Start Foundry Touch Deck.bat"), [
      "@echo off",
      "title Foundry Touch Deck",
      'cd /d "%~dp0"',
      'if not defined FTD_DATA_DIR set "FTD_DATA_DIR=%APPDATA%\\FoundryTouchDeck"',
      '"node\\node.exe" "relay\\src\\server.js"',
      "echo.",
      "echo The relay has stopped. Press any key to close this window.",
      "pause >nul",
      "",
    ].join("\r\n"));
  } else {
    const dataDir = t.os === "darwin" ? '"$HOME/Library/Application Support/FoundryTouchDeck"' : '"${XDG_CONFIG_HOME:-$HOME/.config}/foundry-touch-deck"';
    const file = t.os === "darwin" ? "Start Foundry Touch Deck.command" : "start-foundry-touch-deck.sh";
    fs.writeFileSync(path.join(app, file), [
      "#!/bin/bash",
      'cd "$(dirname "$0")"',
      ...(t.os === "darwin" ? ["# Files from a downloaded ZIP are quarantined; clear that for our own folder only.", "xattr -dr com.apple.quarantine . 2>/dev/null"] : []),
      `export FTD_DATA_DIR="\${FTD_DATA_DIR:-${dataDir.slice(1, -1)}}"`,
      "./node/node relay/src/server.js",
      'echo; read -n 1 -s -r -p "The relay has stopped. Press any key to close."',
      "",
    ].join("\n"));
    fs.chmodSync(path.join(app, file), 0o755);
  }
  fs.writeFileSync(path.join(app, "READ ME.txt"), readme(t).replace(/\n/g, t.os === "win32" ? "\r\n" : "\n"));

  // 5. Zip
  const zip = path.join(OUT, `foundry-touch-deck-${name}.zip`);
  fs.rmSync(zip, { force: true });
  run("zip", ["-qry", zip, top], { cwd: stage });
  fs.rmSync(stage, { recursive: true, force: true });
  console.log(`✓ ${path.relative(ROOT, zip)} (${(fs.statSync(zip).size / 1e6).toFixed(1)} MB)`);
}

function readme(t) {
  const start = t.os === "win32" ? 'double-click "Start Foundry Touch Deck.bat"'
    : t.os === "darwin" ? 'right-click "Start Foundry Touch Deck.command" > Open (the first time; double-click after that)'
      : "run ./start-foundry-touch-deck.sh";
  const data = t.os === "win32" ? "%APPDATA%\\FoundryTouchDeck" : t.os === "darwin" ? "~/Library/Application Support/FoundryTouchDeck" : "~/.config/foundry-touch-deck";
  return `Foundry Touch Deck ${version} (portable, nothing to install)

1. To start the relay, ${start}.
   A window opens showing the deck address, a PIN and a QR code. Keep it open while you play.
${t.os === "win32" ? '   The first time, Windows may say "Windows protected your PC": click More info > Run anyway.\n   If Windows Firewall asks about Node.js, allow it on Private networks so the iPad can connect.\n' : ""}
2. On the iPad, scan the QR code (or type the address) and enter the PIN.

3. In Foundry (on THIS computer, in Chrome, Edge or Firefox), enable the "Foundry Touch Deck" module.
   Install it from: https://github.com/codyjgreen/Foundry-touch-deck/releases/latest/download/module.json
   Leave the module's Relay URL at ws://127.0.0.1:30500/ws.
   The deck shows "Foundry wants to connect": tap Allow.

To stop, close the window. To update, extract the new version anywhere and start it.
Your PIN, deck layouts and settings are kept in ${data}.
`;
}

async function latestNode(major) {
  const list = await (await fetch("https://nodejs.org/dist/index.json")).json();
  const hit = list.find((r) => r.version.startsWith(`v${major}.`) && r.lts);
  if (!hit) throw new Error(`No Node.js ${major} LTS release found`);
  return hit.version;
}

async function nodeBinary(t, bin) {
  const base = `node-${nodeVersion}-${t.node}`;
  const file = `${base}.${t.archive}`;
  const archive = path.join(CACHE, file);
  if (!fs.existsSync(archive)) {
    console.log(`Downloading ${file}…`);
    const r = await fetch(`https://nodejs.org/dist/${nodeVersion}/${file}`);
    if (!r.ok) throw new Error(`Download failed: ${file} (${r.status})`);
    fs.writeFileSync(archive, Buffer.from(await r.arrayBuffer()));
  }
  const sums = await (await fetch(`https://nodejs.org/dist/${nodeVersion}/SHASUMS256.txt`)).text();
  const expected = sums.split("\n").find((l) => l.endsWith(`  ${file}`))?.split(" ")[0];
  const actual = crypto.createHash("sha256").update(fs.readFileSync(archive)).digest("hex");
  if (!expected || expected !== actual) { fs.rmSync(archive); throw new Error(`Checksum mismatch for ${file}`); }

  const outDir = path.join(CACHE, base);
  const out = path.join(outDir, bin);
  if (!fs.existsSync(out)) {
    fs.mkdirSync(outDir, { recursive: true });
    if (t.archive === "zip") run("unzip", ["-qjo", archive, `${base}/${bin}`, "-d", outDir]);
    else run("tar", ["-xzf", archive, "-C", outDir, "--strip-components=2", `${base}/bin/${bin}`]);
  }
  return out;
}
