import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import os from "node:os";
import fs from "node:fs";
import path from "node:path";

process.env.FTD_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "ftd-thumbs-"));
const express = (await import("express")).default;
const sharp = (await import("sharp")).default;
const { mountThumbs } = await import("../src/thumbs.js");

let imgServer, relay, imgOrigin, relayUrl, hits = 0;
before(async () => {
  const big = await sharp({ create: { width: 1200, height: 900, channels: 3, background: "#c33" } }).png().toBuffer();
  imgServer = http.createServer((req, res) => { hits++; res.writeHead(200, { "content-type": "image/png" }).end(big); });
  await new Promise((r) => imgServer.listen(0, "127.0.0.1", r));
  imgOrigin = `http://127.0.0.1:${imgServer.address().port}`;
  const app = express();
  mountThumbs(app, { allowedOrigins: () => new Set([imgOrigin]) });
  relay = http.createServer(app);
  await new Promise((r) => relay.listen(0, "127.0.0.1", r));
  relayUrl = `http://127.0.0.1:${relay.address().port}`;
});
after(() => { imgServer.close(); relay.close(); });

test("resizes allowed images to a small cached webp", async () => {
  const u = `${relayUrl}/img?w=90&u=${encodeURIComponent(imgOrigin + "/art/boss.png")}`;
  const r = await fetch(u);
  assert.equal(r.status, 200);
  assert.equal(r.headers.get("content-type"), "image/webp");
  const meta = await sharp(Buffer.from(await r.arrayBuffer())).metadata();
  assert.equal(meta.width, 96, "snapped to a standard size bucket");
  await fetch(u);
  assert.equal(hits, 1, "second request served from disk cache");
});

test("refuses hosts that aren't Foundry or a known asset CDN", async () => {
  const r = await fetch(`${relayUrl}/img?w=96&u=${encodeURIComponent("http://169.254.169.254/latest/meta-data")}`);
  assert.equal(r.status, 403);
  const r2 = await fetch(`${relayUrl}/img?w=96&u=${encodeURIComponent("file:///etc/passwd")}`);
  assert.equal(r2.status, 403);
});
