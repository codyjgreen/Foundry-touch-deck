// The relay can be started and stopped in-process (the desktop app does this), and reports a busy port.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

test("startRelay listens, answers /api/health, closes cleanly; a busy port rejects with EADDRINUSE", async () => {
  process.env.FTD_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "ftd-start-"));
  process.env.FTD_PORT = "39993";
  const { startRelay } = await import("../src/start.js");
  const a = await startRelay();
  try {
    assert.equal(a.cfg.port, 39993);
    const h = await (await fetch("http://127.0.0.1:39993/api/health")).json();
    assert.equal(h.ok, true);
    assert.equal(a.status().bridge.online, false);
    await assert.rejects(startRelay(), (e) => e.code === "EADDRINUSE");
  } finally { await a.close(); }
  await assert.rejects(fetch("http://127.0.0.1:39993/api/health"));
  delete process.env.FTD_PORT;
});
