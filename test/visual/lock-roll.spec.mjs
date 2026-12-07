// The Token tab locked to one token, and a Party roll the players were asked to make.
// The demo world answers neither "token.watch" nor "party.request", so those replies (and the
// state that follows them) are supplied here; everything else goes to the real relay.
import { test, expect } from "@playwright/test";
import { settle, openTab, picture, expectNoSidewaysScroll } from "./helpers.mjs";

const ROWS = [
  { actorId: "pc1", name: "Hans Gruber", waiting: true, player: "Alex" },
  { actorId: "pc2", name: "Mirabelle Thistledown the Unyielding", waiting: true, player: "Bartholomew" },
  { actorId: "pc3", name: "Sir Reginald", offline: true },
  { actorId: "pc4", name: "Pip", waiting: true, player: "Dee" },
  { actorId: "pc5", name: "Old Tom", waiting: true, player: "Sam" },
];

/**
 * Sits between the page and the relay. → { push(topic, data), selected() }: send the page an
 * event, and the token cards Foundry last said were selected.
 */
async function tap(page) {
  const link = { ws: null, selected: [] };
  await page.routeWebSocket(/\/ws/, (ws) => {
    link.ws = ws;
    const server = ws.connectToServer();
    server.onMessage((raw) => {
      try { const m = JSON.parse(raw); if (Array.isArray(m?.data?.selected)) link.selected = m.data.selected; } catch { /* not ours */ }
      ws.send(raw);
    });
    ws.onMessage((raw) => {
      let m;
      try { m = JSON.parse(raw); } catch { return server.send(raw); }
      const reply = (data) => ws.send(JSON.stringify({ v: 1, kind: "res", id: m.id, ok: true, data }));
      if (m.kind === "req" && m.action === "token.watch") return reply({ watching: m.params?.tokenIds ?? [] });
      if (m.kind === "req" && m.action === "party.request") return reply({ requestId: "req-1", results: ROWS });
      return server.send(raw);
    });
  });
  return { push: (topic, data) => link.ws.send(JSON.stringify({ v: 1, kind: "evt", topic, data })), selected: () => link.selected };
}

test("Token tab locked to one token while Foundry selects others", async ({ page }, testInfo) => {
  const relay = await tap(page);
  await openTab(page, testInfo, "token");
  const lock = page.getByRole("button", { name: "Lock", exact: true });
  await expect(lock).toHaveAttribute("aria-pressed", "false");
  await lock.click();
  const card = relay.selected()[0];
  expect(card, "the demo world starts with a token selected").toBeTruthy();
  await expect(page.getByRole("button", { name: "Locked", exact: true })).toHaveAttribute("aria-pressed", "true");

  // Foundry's selection moves on: the locked token now arrives as "watched", and the bar names the others.
  const other = (id, name) => ({ ...card, tokenId: id, name });
  relay.push("state.patch", { watched: [card], selected: [other("x1", "Seraphine"), other("x2", "Goblin Archer")] });
  const bar = page.getByRole("status").filter({ hasText: `Locked to ${card.name}` });
  await expect(bar).toContainText("Selected there now: Seraphine, Goblin Archer.");
  await expect(page.getByRole("tablist", { name: "Selected tokens" })).toHaveCount(0);
  await expect(page.locator("h2").filter({ hasText: card.name }).first()).toBeVisible();
  for (const b of [bar.getByRole("button", { name: "Unlock" }), page.getByRole("button", { name: "Locked", exact: true })]) {
    const box = await b.boundingBox();
    expect(box.height, "lock control too short to tap").toBeGreaterThanOrEqual(44);
    expect(box.width, "lock control too narrow to tap").toBeGreaterThanOrEqual(44);
  }
  await bar.evaluate((el) => el.scrollIntoView({ block: "start" }));
  await settle(page);
  await expectNoSidewaysScroll(page);
  await picture(page, testInfo, "token-locked");

  // The token leaves the scene: the bar says so, and Unlock brings the usual view back.
  relay.push("state.patch", { watched: [], selected: [], tokens: [] });
  await expect(page.getByRole("status").filter({ hasText: "isn't on this scene any more" })).toBeVisible();
  await expectNoSidewaysScroll(page);
  await page.getByRole("button", { name: "Unlock" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Locked to" })).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem("ftd.tokenLock"))).toBeNull();
});

test("Party roll the players make: waiting, rolled, nobody online, not rolled", async ({ page }, testInfo) => {
  const relay = await tap(page);
  await openTab(page, testInfo, "party");
  const section = page.locator("section").filter({ has: page.getByRole("heading", { name: "Party roll" }) });
  await section.getByRole("button", { name: "Players roll" }).click();
  await expect(section.getByRole("group", { name: "Who sees it" })).toHaveCount(0);
  await section.getByRole("button", { name: "Perception", exact: true }).click();
  const results = section.getByRole("status");
  await expect(results).toContainText("waiting for 4");
  const height = async () => Math.round((await results.locator(".ruled").boundingBox()).height);
  const before = await height();

  relay.push("party.rollResult", { requestId: "req-1", actorId: "pc4", name: "Pip", total: 17 });
  relay.push("party.rollResult", { requestId: "req-1", actorId: "pc5", name: "Old Tom", declined: true });
  await expect(results).toContainText("waiting for 2");
  await expect(results.getByRole("button", { name: /Roll for/ })).toHaveCount(4); // the two still waiting, the one nobody answered for (offline) and the one not rolled
  // Rows are the same height whatever they say, so nothing below shifts as answers arrive.
  expect(await height(), "the list changed height when answers arrived").toBe(before);
  await results.scrollIntoViewIfNeeded();
  await settle(page);
  await expectNoSidewaysScroll(page);
  await picture(page, testInfo, "party-players-roll");
});
