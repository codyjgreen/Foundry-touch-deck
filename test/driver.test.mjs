// Which GM browser drives the deck (module/scripts/driver.js): paired and healthy beats paired-but-failing beats unpaired,
// then lowest user id, then the oldest tab.
import { test } from "node:test";
import assert from "node:assert/strict";
import { pickDriver, rankOf } from "../module/scripts/driver.js";

const online = (...ids) => new Set(ids);

test("a paired GM browser drives even when an unpaired GM with a lower id is online", () => {
  // The QA case: "Cody Green" (USr…) sorts before "Gamemaster" (zLg…) but only Gamemaster is paired.
  const cands = [{ userId: "USrE", rank: rankOf({ enabled: true, secret: "" }) }, { userId: "zLgU", rank: rankOf({ enabled: true, secret: "s3cret" }) }];
  assert.equal(pickDriver(cands, online("USrE", "zLgU")).userId, "zLgU");
});

test("ties go to the lowest user id; GMs who are offline or have the deck off never drive", () => {
  assert.equal(pickDriver([{ userId: "b", rank: 0 }, { userId: "a", rank: 0 }], online("a", "b")).userId, "a");
  assert.equal(pickDriver([{ userId: "a", rank: 0 }, { userId: "b", rank: 2 }], online("b")).userId, "b");
  assert.equal(pickDriver([{ userId: "a", rank: null }, { userId: "b", rank: 2 }], online("a", "b")).userId, "b");
  assert.equal(pickDriver([{ userId: "a", rank: null }], online("a")), null);
});

test("rank: off → null, unpaired → 2, paired but failing → 1, paired → 0", () => {
  assert.equal(rankOf({ enabled: false, secret: "x" }), null);
  assert.equal(rankOf({ enabled: true, secret: "" }), 2);
  assert.equal(rankOf({ enabled: true, secret: "x", unhealthy: true }), 1);
  assert.equal(rankOf({ enabled: true, secret: "x" }), 0);
});

test("a co-GM with a stale secret that can't reach the relay gives way to the GM whose browser can", () => {
  const cands = [{ userId: "a", rank: rankOf({ enabled: true, secret: "old", unhealthy: true }) }, { userId: "b", rank: rankOf({ enabled: true, secret: "s" }) }];
  assert.equal(pickDriver(cands, online("a", "b")).userId, "b");
});

test("two tabs of the same GM: only the one open longest drives", () => {
  const tabs = [{ userId: "a", rank: 0, since: 2000, instanceId: "new" }, { userId: "a", rank: 0, since: 1000, instanceId: "old" }];
  assert.equal(pickDriver(tabs, online("a")).instanceId, "old");
});
