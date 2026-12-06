// Scene > Sketch against the fake world: draw a stroke, turn a line into a door, undo, erase,
// and the map always fits on the screen above the bottom bar.
import { test, expect } from "@playwright/test";
import { settle, openTab, expectNoSidewaysScroll, expectInsideViewport } from "./helpers.mjs";

/** Drag across the sketch panel through points given as fractions of its size. */
async function drag(page, panel, pts) {
  await panel.evaluate((el) => el.scrollIntoView({ block: "end" }));
  const b = await panel.boundingBox();
  const at = ([fx, fy]) => [b.x + b.width * fx, b.y + b.height * fy];
  await page.mouse.move(...at(pts[0]));
  await page.mouse.down();
  for (const p of pts.slice(1)) await page.mouse.move(...at(p), { steps: 6 });
  await page.mouse.up();
}

test("Sketch: draw, make a door, undo and erase", async ({ page }, testInfo) => {
  await page.addInitScript(() => localStorage.setItem("ftd.scenetab", "sketch"));
  await openTab(page, testInfo, "scene");
  const panel = page.getByRole("application", { name: /^Sketch on / });
  await expect(panel).toBeVisible();
  await settle(page);
  await expectNoSidewaysScroll(page);
  // The map fits in the scrolling area (which ends where the bottom button bar starts): on big screens
  // as it opens, on small ones once the toolbars are scrolled past.
  await panel.evaluate((el) => el.scrollIntoView({ block: "end" }));
  const main = await page.locator("main").boundingBox();
  const map = await panel.boundingBox();
  expect(map.y, "the top of the map can't be seen").toBeGreaterThanOrEqual(main.y - 1);
  expect(map.y + map.height, "the map hides under the bottom bar").toBeLessThanOrEqual(main.y + main.height + 1);
  expect(map.height, "the map is too small to draw on").toBeGreaterThanOrEqual(200);
  await expectInsideViewport(page, panel, "the sketch map");

  const tool = (name) => page.getByRole("group", { name: "Sketch tool" }).getByRole("button", { name });
  const undo = page.getByRole("button", { name: "Undo" });
  // The fake world is shared by every screen size: undo what an earlier run left behind.
  for (let i = 0; i < 20 && await undo.isEnabled(); i++) { await undo.click(); await page.waitForTimeout(300); }
  await expect(undo).toBeDisabled();
  // Undo is only offered for a line the deck drew itself.
  await tool("Pen").click();
  await drag(page, panel, [[0.3, 0.3], [0.5, 0.35], [0.6, 0.5]]);
  await expect(undo).toBeEnabled();

  await tool("Walls").click();
  await page.getByRole("button", { name: "Door", exact: true }).click();
  await drag(page, panel, [[0.4, 0.7], [0.6, 0.7]]);
  await expect(page.getByText(/wall.* added/)).toBeVisible();

  await undo.click(); // the door
  await undo.click(); // the stroke
  await expect(undo).toBeDisabled();

  await tool("Pen").click();
  await drag(page, panel, [[0.2, 0.2], [0.4, 0.2]]);
  await expect(undo).toBeEnabled();
  await tool("Eraser").click();
  await drag(page, panel, [[0.3, 0.1], [0.3, 0.3]]);
  // Erasing the only line leaves nothing to undo.
  await expect(undo).toBeDisabled();
});
