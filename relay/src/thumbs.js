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
const SIZES = [48, 96, 160, 256, 384, 640];
const STATIC_HOSTS = [/^assets\.forge-vtt\.com$/i, /(^|\.)forge-vtt\.com$/i];
const MAX_BYTES = 20 * 1024 * 1024;
const inflight = new Map();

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
    if (!sharp) return res.redirect(302, url.href);

    const w = snap(Math.max(16, Math.min(1024, Number(req.query.w) || 96)));
    const key = crypto.createHash("sha1").update(`${url.href}|${w}`).digest("hex");
    const file = path.join(CACHE_DIR, `${key}.webp`);
    const send = () => res.set("Cache-Control", "public, max-age=604800, immutable").type("image/webp").sendFile(`${key}.webp`, { root: CACHE_DIR });

    if (fs.existsSync(file)) return send();
    try {
      if (!inflight.has(key)) {
        inflight.set(key, (async () => {
          const r = await fetch(url, { signal: AbortSignal.timeout(15000), redirect: "follow" });
          if (!r.ok) throw new Error(`upstream ${r.status}`);
          const len = Number(r.headers.get("content-length") || 0);
          if (len > MAX_BYTES) throw new Error("too large");
          const buf = Buffer.from(await r.arrayBuffer());
          const out = await sharp(buf, { animated: false, limitInputPixels: 40_000_000 })
            .resize({ width: w, height: w, fit: "inside", withoutEnlargement: true })
            .webp({ quality: 80, effort: 3 })
            .toBuffer();
          fs.writeFileSync(file + ".tmp", out);
          fs.renameSync(file + ".tmp", file);
        })().finally(() => inflight.delete(key)));
      }
      await inflight.get(key);
      send();
    } catch {
      // Can't fetch/convert (e.g. animated webm, odd format): let the browser load the original.
      res.redirect(302, url.href);
    }
  });
}
