// Builds dist/module.zip + dist/module.json for a GitHub release (manifest-URL install).
// Usage: npm run package:module -- <github-owner>/<repo>
import fs from "node:fs";
import { execFileSync } from "node:child_process";

const manifest = JSON.parse(fs.readFileSync("module/module.json", "utf8"));
// Default: the repo already named in module.json's "url".
const repo = process.argv[2] ?? manifest.url?.match(/github\.com\/([^/]+\/[^/]+)/)?.[1];
if (repo) {
  manifest.url = `https://github.com/${repo}`;
  manifest.manifest = `https://github.com/${repo}/releases/latest/download/module.json`;
  manifest.download = `https://github.com/${repo}/releases/download/v${manifest.version}/module.zip`;
}
fs.rmSync("dist", { recursive: true, force: true });
fs.mkdirSync("dist/foundry-touch-deck", { recursive: true });
fs.cpSync("module", "dist/foundry-touch-deck", { recursive: true });
fs.writeFileSync("dist/foundry-touch-deck/module.json", JSON.stringify(manifest, null, 2) + "\n");
fs.copyFileSync("dist/foundry-touch-deck/module.json", "dist/module.json");
execFileSync("zip", ["-qr", "../module.zip", "."], { cwd: "dist/foundry-touch-deck" });
console.log(`dist/module.zip + dist/module.json (v${manifest.version})${repo ? ` for ${repo}` : " — pass owner/repo to set release URLs"}`);
