// Scene > Sketch against the fake world: draw a stroke, turn a line into a door, undo, erase,
// spell areas, stamps, rooms with doors, GM-only and Pencil mode, and the map always fits on the
// screen above the bottom bar.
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

async function openSketch(page, testInfo) {
  await page.addInitScript(() => { localStorage.setItem("ftd.scenetab", "sketch"); localStorage.removeItem("ftd.sketch.pencil"); localStorage.removeItem("ftd.sketch.gmOnly"); });
  await openTab(page, testInfo, "scene");
  const panel = page.getByRole("application", { name: /^Sketch on / });
  await expect(panel).toBeVisible();
  await settle(page);
  const undo = page.getByRole("button", { name: "Undo" });
  // The fake world is shared by every screen size: undo what an earlier run left behind.
  for (let i = 0; i < 30 && await undo.isEnabled(); i++) { await undo.click(); await page.waitForTimeout(250); }
  await expect(undo).toBeDisabled();
  const tool = (name) => page.locator('[role="group"][aria-label$=" tool"]').getByRole("button", { name, exact: true });
  return { panel, undo, tool };
}

test("Sketch: draw, make a door, undo and erase", async ({ page }, testInfo) => {
  const { panel, undo, tool } = await openSketch(page, testInfo);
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

  // Undo is only offered for a line the deck drew itself.
  await tool("Pen").click();
  await drag(page, panel, [[0.3, 0.3], [0.5, 0.35], [0.6, 0.5]]);
  await expect(undo).toBeEnabled();

  await tool("Walls").click();
  await page.getByRole("group", { name: "Wall type" }).getByRole("button", { name: "Door", exact: true }).click();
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

test("Sketch: spell area, stamps, a room with a door, GM only and Pencil mode", async ({ page }, testInfo) => {
  const { panel, undo, tool } = await openSketch(page, testInfo);

  // A spell area shows its size while it's dragged and lands in Foundry.
  await tool("Spell area").click();
  await page.getByRole("group", { name: "Spell area shape" }).getByRole("button", { name: "Cone" }).click();
  await drag(page, panel, [[0.5, 0.5], [0.5, 0.2]]);
  await expect(undo).toBeEnabled();

  // Numbered stamps count up; a label needs its text first.
  await tool("Stamp").click();
  const next = page.getByRole("button", { name: /^Next: / });
  await expect(next).toHaveText(/Next: 1/);
  await drag(page, panel, [[0.3, 0.3]]);
  await expect(next).toHaveText(/Next: 2/);
  await page.getByRole("group", { name: "Stamp" }).getByRole("button", { name: "Label" }).click();
  await drag(page, panel, [[0.35, 0.35]]);
  await expect(page.getByText("Type the label first")).toBeVisible();
  await page.getByRole("textbox", { name: "Label text" }).fill("Ambush!");
  await page.getByRole("button", { name: "GM only" }).click();
  await expect(page.getByRole("button", { name: "GM only" })).toHaveAttribute("aria-pressed", "true");
  await drag(page, panel, [[0.35, 0.35]]);
  await page.getByRole("button", { name: "GM only" }).click();

  // A room, then a door tapped into its top wall.
  await tool("Room").click();
  await drag(page, panel, [[0.3, 0.3], [0.7, 0.7]]);
  await expect(page.getByText("Room added")).toBeVisible();
  await tool("Door").click();
  await drag(page, panel, [[0.5, 0.3]]);
  await expect(page.getByText("Door added")).toBeVisible();
  await expectNoSidewaysScroll(page);

  // Undo takes back the door, the room, both stamps and the cone, one at a time.
  for (let i = 0; i < 5; i++) { await expect(undo).toBeEnabled(); await undo.click(); await page.waitForTimeout(250); }
  await expect(undo).toBeDisabled();

  // Pencil mode: a finger (touch) moves the map instead of drawing.
  await page.getByRole("button", { name: "Pencil", exact: true }).click();
  await tool("Pen").click();
  const b = await panel.boundingBox();
  const fit = page.getByRole("button", { name: "Fit map" });
  await expect(fit).toHaveCount(0);
  await panel.dispatchEvent("pointerdown", { pointerId: 7, pointerType: "touch", isPrimary: true, clientX: b.x + b.width / 2, clientY: b.y + b.height / 2, buttons: 1 });
  await panel.dispatchEvent("pointermove", { pointerId: 7, pointerType: "touch", isPrimary: true, clientX: b.x + b.width / 2 + 60, clientY: b.y + b.height / 2 + 20, buttons: 1 });
  await panel.dispatchEvent("pointerup", { pointerId: 7, pointerType: "touch", isPrimary: true, clientX: b.x + b.width / 2 + 60, clientY: b.y + b.height / 2 + 20 });
  await expect(fit, "the map moved").toBeVisible();
  await expect(undo, "and nothing was drawn").toBeDisabled();
  await fit.click();
  await page.getByRole("button", { name: "Pencil", exact: true }).click();
});
