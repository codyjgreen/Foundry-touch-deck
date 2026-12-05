// Keep the app in step with the release: version from module/module.json, relay dependencies from relay/package.json.
import fs from "node:fs";
const read = (p) => JSON.parse(fs.readFileSync(new URL(p, import.meta.url), "utf8"));
const pkg = read("../package.json");
const { version } = read("../../module/module.json");
const relayDeps = read("../../relay/package.json").dependencies;
let changed = pkg.version !== version;
pkg.version = version;
for (const [name, range] of Object.entries(relayDeps)) {
  if (name === "qrcode-terminal") continue; // console QR only; the app draws its own
  if (pkg.dependencies[name] !== range) { pkg.dependencies[name] = range; changed = true; }
}
if (changed) fs.writeFileSync(new URL("../package.json", import.meta.url), JSON.stringify(pkg, null, 2) + "\n");
console.log(`desktop ${version}${changed ? " (package.json updated; run npm install if dependencies changed)" : ""}`);
