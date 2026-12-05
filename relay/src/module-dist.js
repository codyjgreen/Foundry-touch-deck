// Serves the Foundry module straight from this repo so Foundry can install/update it with
//   Manifest URL: http://<relay-host>:<port>/module/module.json
// No GitHub release needed. The zip is built in memory (deflate) from ../module.
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { ROOT } from "./config.js";

const MODULE_DIR = path.resolve(ROOT, "..", "module");

function listFiles(dir, base = dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = path.join(dir, e.name);
    if (e.name.startsWith(".")) return [];
    return e.isDirectory() ? listFiles(full, base) : [path.relative(base, full).split(path.sep).join("/")];
  });
}

/** Minimal ZIP writer (deflate, no zip64) — plenty for a ~100 KB module. */
export function buildZip(files) {
  const local = [];
  const central = [];
  let offset = 0;
  for (const { name, data } of files) {
    const nameBuf = Buffer.from(name);
    const deflated = zlib.deflateRawSync(data);
    const crc = zlib.crc32(data);
    const h = Buffer.alloc(30);
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x0800, 6); h.writeUInt16LE(8, 8);
    h.writeUInt32LE(0, 10); h.writeUInt32LE(crc, 14); h.writeUInt32LE(deflated.length, 18); h.writeUInt32LE(data.length, 22);
    h.writeUInt16LE(nameBuf.length, 26); h.writeUInt16LE(0, 28);
    local.push(h, nameBuf, deflated);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(0x0800, 8); c.writeUInt16LE(8, 10);
    c.writeUInt32LE(0, 12); c.writeUInt32LE(crc, 16); c.writeUInt32LE(deflated.length, 20); c.writeUInt32LE(data.length, 24);
    c.writeUInt16LE(nameBuf.length, 28); c.writeUInt32LE(offset, 42);
    central.push(c, nameBuf);
    offset += 30 + nameBuf.length + deflated.length;
  }
  const cd = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...local, cd, end]);
}

function manifestFor(baseUrl) {
  const m = JSON.parse(fs.readFileSync(path.join(MODULE_DIR, "module.json"), "utf8"));
  m.manifest = `${baseUrl}/module/module.json`;
  m.download = `${baseUrl}/module/module.zip`;
  return m;
}

export function mountModuleDist(app) {
  if (!fs.existsSync(path.join(MODULE_DIR, "module.json"))) return;
  const base = (req) => `${req.protocol}://${req.get("host")}`;
  app.get("/module/module.json", (req, res) => res.json(manifestFor(base(req))));
  app.get("/module/module.zip", (req, res) => {
    const manifest = manifestFor(base(req));
    const files = listFiles(MODULE_DIR).map((name) => ({
      name,
      data: name === "module.json" ? Buffer.from(JSON.stringify(manifest, null, 2)) : fs.readFileSync(path.join(MODULE_DIR, name)),
    }));
    res.type("application/zip").set("Content-Disposition", "attachment; filename=module.zip").send(buildZip(files));
  });
}
