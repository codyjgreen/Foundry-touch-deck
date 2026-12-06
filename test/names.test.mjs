// Same-named creatures get numbers in the deck's lists (module state.js numberSameNames).
import { test } from "node:test";
import assert from "node:assert/strict";
import { numberSameNames } from "../module/scripts/state.js";

test("three Goblins become Goblin 1–3 by token id, whatever the order; unique names stay as they are", () => {
  const list = [{ id: "t3", name: "Goblin" }, { id: "t9", name: "Dragon" }, { id: "t1", name: "Goblin" }, { id: "t2", name: "Goblin" }];
  assert.deepEqual(numberSameNames(list, (x) => x.id).map((x) => x.name), ["Goblin 3", "Dragon", "Goblin 1", "Goblin 2"]);
});

test("screens list names devices by kind and browser", async () => {
  const { deviceLabel } = await import("../web/src/lib/device.js");
  assert.equal(deviceLabel("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/17.0 Safari/605.1.15", 5), "iPad · Safari");
  assert.equal(deviceLabel("Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/120.0 Mobile Safari/537.36"), "Android phone · Chrome");
  assert.equal(deviceLabel("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0 Safari/537.36 Edg/120.0"), "Windows · Edge");
  assert.equal(deviceLabel("Mozilla/5.0 (X11; Linux x86_64; rv:120.0) Gecko/20100101 Firefox/120.0"), "Linux · Firefox");
  assert.equal(deviceLabel(""), "Browser");
});
