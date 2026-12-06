// /img?u=<absolute image url>&w=<px>: downscaled, disk-cached WebP thumbnails.
//
// Foundry art is often 768px+ and 300-400 KB; the deck shows it at 40-120px. Resizing here
// cuts the iPad's download and decode work by ~50-100x. Only origins the bridge reported
// (the Foundry server) plus known asset CDNs are fetched, so this can't be used as an open proxy.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { DATA_DIR } from "./config.js";

const CACHE_DIR = path.join(DATA_DIR, "img-cache");
// The two largest are for journal maps and handouts read at page width on a sharp screen.
const SIZES = [48, 96, 160, 256, 384, 640, 1024, 1600];
// The Forge asset CDN only; a Forge game server is already allowed as the bridge origin.
const STATIC_HOSTS = [/^assets\.forge-vtt\.com$/i];
const MAX_BYTES = 20 * 1024 * 1024;
const MAX_CACHE_BYTES = 500 * 1024 * 1024;
const MAX_REDIRECTS = 3;
const inflight = new Map();
// Only image files are fetched (by extension), so the proxy can't be pointed at other Foundry endpoints,
// and at most a few downloads/conversions run at once; the rest wait, and past a short queue the browser
// is simply sent to the original.
const IMAGE_PATH = /\.(png|jpe?g|webp|gif|avif|bmp|tiff?|svg)$/i;
const isImagePath = (u) => { try { return IMAGE_PATH.test(decodeURIComponent(u.pathname)); } catch { return false; } };
const MAX_ACTIVE = 4, MAX_WAITING = 32;
let active = 0;
const waiting = [];
async function withSlot(fn) {
  if (active >= MAX_ACTIVE) {
    if (waiting.length >= MAX_WAITING) throw new Error("busy");
    await new Promise((r) => waiting.push(r));
  }
  active++;
  try { return await fn(); }
  finally { active--; waiting.shift()?.(); }
}

let sharp = null;
try { sharp = (await import("sharp")).default; sharp.cache({ memory: 64 }); }
catch { console.warn("[thumbs] sharp unavailable — images will be served at full size"); }

const snap = (w) => SIZES.find((s) => s >= w) ?? SIZES.at(-1);

export function mountThumbs(app, { allowedOrigins }) {
  fs.mkdirSync(CACHE_DIR, { recursive: true });

  const allowed = (u) => {
    if (!/^https?:$/.test(u.protocol)) return false;
    if (allowedOrigins().has(u.origin)) return true;
    return STATIC_HOSTS.some((re) => re.test(u.hostname));
  };

  app.get("/img", async (req, res) => {
    let url;
    try { url = new URL(String(req.query.u ?? "")); } catch { return res.status(400).end(); }
    if (!allowed(url)) return res.status(403).end();
    // Not an image file (a .webm token, say): the relay doesn't fetch it; the browser loads the original itself.
    if (!sharp || !isImagePath(url)) return res.redirect(302, url.href);

    const w = snap(Math.max(16, Math.min(1600, Number(req.query.w) || 96)));
    const key = crypto.createHash("sha1").update(`${url.href}|${w}`).digest("hex");
    const file = path.join(CACHE_DIR, `${key}.webp`);
    const send = () => res.set("Cache-Control", "public, max-age=604800, immutable").type("image/webp").sendFile(`${key}.webp`, { root: CACHE_DIR });

    if (fs.existsSync(file)) return send();
    try {
      if (!inflight.has(key)) {
        inflight.set(key, withSlot(async () => {
          const buf = await download(url, allowed);
          const out = await sharp(buf, { animated: false, limitInputPixels: 40_000_000 })
            .resize({ width: w, height: w, fit: "inside", withoutEnlargement: true })
            .webp({ quality: 80, effort: 3 })
            .toBuffer();
          fs.writeFileSync(file + ".tmp", out);
          fs.renameSync(file + ".tmp", file);
          pruneSoon();
        }).finally(() => inflight.delete(key)));
      }
      await inflight.get(key);
      send();
    } catch {
      // Can't fetch/convert (e.g. animated webm, odd format): let the browser load the original.
      res.redirect(302, url.href);
    }
  });
}

/** Fetch with every redirect hop re-checked against the allowlist, and a hard size cap. */
async function download(start, allowed) {
  let url = start;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const r = await fetch(url, { signal: AbortSignal.timeout(15000), redirect: "manual" });
    if (r.status >= 300 && r.status < 400 && r.headers.get("location")) {
      url = new URL(r.headers.get("location"), url);
      if (!allowed(url) || !isImagePath(url)) throw new Error("redirect to a host or file that isn't allowed");
      continue;
    }
    if (!r.ok) throw new Error(`upstream ${r.status}`);
    if (!/^image\//i.test(r.headers.get("content-type") ?? "image/")) throw new Error("not an image");
    if (Number(r.headers.get("content-length") || 0) > MAX_BYTES) throw new Error("too large");
    const chunks = [];
    let total = 0;
    for await (const c of r.body) {
      total += c.length;
      if (total > MAX_BYTES) throw new Error("too large");
      chunks.push(c);
    }
    return Buffer.concat(chunks);
  }
  throw new Error("too many redirects");
}

/** Keep the disk cache bounded: drop the oldest thumbnails past MAX_CACHE_BYTES. */
let pruneTimer = null;
function pruneSoon() {
  if (pruneTimer) return;
  pruneTimer = setTimeout(() => {
    pruneTimer = null;
    try {
      const files = fs.readdirSync(CACHE_DIR).filter((f) => f.endsWith(".webp"))
        .map((f) => { const st = fs.statSync(path.join(CACHE_DIR, f)); return { f, size: st.size, t: st.atimeMs }; })
        .sort((a, b) => a.t - b.t);
      let total = files.reduce((n, x) => n + x.size, 0);
      for (const x of files) { if (total <= MAX_CACHE_BYTES) break; fs.rmSync(path.join(CACHE_DIR, x.f), { force: true }); total -= x.size; }
    } catch { /* best effort */ }
  }, 30_000);
  pruneTimer.unref?.();
}
