// Which GM browser drives the deck (module/scripts/driver.js): paired beats unpaired, then lowest user id.
import { test } from "node:test";
import assert from "node:assert/strict";
import { pickDriver, rankOf } from "../module/scripts/driver.js";

const online = (...ids) => new Set(ids);

test("a paired GM browser drives even when an unpaired GM with a lower id is online", () => {
  // The QA case: "Cody Green" (USr…) sorts before "Gamemaster" (zLg…) but only Gamemaster is paired.
  const cands = [{ userId: "USrE", rank: rankOf({ enabled: true, secret: "" }) }, { userId: "zLgU", rank: rankOf({ enabled: true, secret: "s3cret" }) }];
  assert.equal(pickDriver(cands, online("USrE", "zLgU")), "zLgU");
});

test("ties go to the lowest user id; GMs who are offline or have the deck off never drive", () => {
  assert.equal(pickDriver([{ userId: "b", rank: 0 }, { userId: "a", rank: 0 }], online("a", "b")), "a");
  assert.equal(pickDriver([{ userId: "a", rank: 0 }, { userId: "b", rank: 1 }], online("b")), "b");
  assert.equal(pickDriver([{ userId: "a", rank: null }, { userId: "b", rank: 1 }], online("a", "b")), "b");
  assert.equal(pickDriver([{ userId: "a", rank: null }], online("a")), null);
});

test("rank: off → null, enabled without a secret → 1, paired → 0", () => {
  assert.equal(rankOf({ enabled: false, secret: "x" }), null);
  assert.equal(rankOf({ enabled: true, secret: "" }), 1);
  assert.equal(rankOf({ enabled: true, secret: "x" }), 0);
});
