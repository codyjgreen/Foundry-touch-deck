// The journal image viewer and the mouse wheel on sideways strips: what a desktop browser needs.
// The demo world has no picture pages, so the reply to "journal.page" is replaced with one, and the
// picture itself is a drawn map (2400 x 1600) instead of a file on a Foundry server.
import { test, expect } from "@playwright/test";
import { freeze, settle, openTab, picture, expectInsideViewport } from "./helpers.mjs";

const MAP = `<svg xmlns="http://www.w3.org/2000/svg" width="2400" height="1600" viewBox="0 0 2400 1600">
  <rect width="2400" height="1600" fill="#d9c9a3"/>
  <g stroke="#7a6a48" stroke-width="2">${Array.from({ length: 23 }, (_, i) => `<path d="M${(i + 1) * 100} 0V1600"/>`).join("")}${Array.from({ length: 15 }, (_, i) => `<path d="M0 ${(i + 1) * 100}H2400"/>`).join("")}</g>
  <rect x="300" y="300" width="700" height="500" fill="#8c2433"/><rect x="1400" y="700" width="600" height="600" fill="#2f62b0"/>
  <circle cx="1200" cy="800" r="60" fill="#1c1a1f"/>
</svg>`;
const ENTRY = "JournalEntry.j1";
const PAGES = ["Labelled map of the lower caves", "Handout: the torn letter", "Upper galleries", "The flooded shrine", "Goblin warrens", "Secret doors and traps", "Random encounters", "Treasure"]
  .map((name, i) => ({ uuid: `${ENTRY}.JournalEntryPage.img${i}`, name }));

/** Answer journal.page with a picture page; everything else goes to the real relay. */
async function pictureJournal(page) {
  await page.routeWebSocket(/\/ws/, (ws) => {
    const server = ws.connectToServer();
    ws.onMessage((raw) => {
      let m;
      try { m = JSON.parse(raw); } catch { return server.send(raw); }
      if (m.kind === "req" && m.action === "journal.page") {
        const at = PAGES.find((p) => p.uuid === m.params?.uuid) ?? PAGES[0];
        return ws.send(JSON.stringify({ v: 1, kind: "res", id: m.id, ok: true, data: {
          uuid: at.uuid, name: at.name, type: "image", entryUuid: ENTRY, entryName: "GM Handouts & Labelled Maps", html: "",
          src: "https://foundry.example.com/maps/lower-caves.webp", rawSrc: "maps/lower-caves.webp", caption: null, pages: PAGES,
        } }));
      }
      return server.send(raw);
    });
  });
}

/**
 * Every picture request (the relay's thumbnails, the made-up Foundry address, and the demo page's own
 * "maps/cave.webp", which the fake world leaves relative) gets the drawn map.
 * Call after openTab: the newest route wins, and openTab blocks everything outside this computer.
 */
async function drawnPictures(page, seen = []) {
  await page.route(/\/img\?|foundry\.example\.com|\/maps\//, (route) => { seen.push(route.request().url()); return route.fulfill({ contentType: "image/svg+xml", body: MAP }); });
  return seen;
}

/** Journals, reached the way a GM does: the deck connects first, then the tab is opened. */
async function openJournals(page, testInfo) {
  await openTab(page, testInfo, "deck");
  await drawnPictures(page);
  await page.locator("#ftd-tab-journal").click();
}

async function openPicturePage(page, testInfo) {
  await pictureJournal(page);
  await openJournals(page, testInfo);
  await page.getByRole("navigation", { name: "Journals" }).getByRole("button", { name: /Chapter 1/ }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(PAGES[0].name);
}

const zoomButton = (page) => page.getByRole("button", { name: /open full size to zoom/ });
const percent = async (dialog) => Number((await dialog.getByLabel(/^Zoom \d+ percent$/).textContent()).replace("%", ""));

async function openViewer(page) {
  await zoomButton(page).click();
  const dialog = page.getByRole("dialog", { name: /full size/ });
  await expect(dialog.getByLabel(/^Zoom \d+ percent$/)).toBeVisible();
  return dialog;
}

test("picture page: the reader shows a zoom button and the viewer opens fitted", async ({ page }, testInfo) => {
  await openPicturePage(page, testInfo);
  await expect(zoomButton(page)).toBeVisible();
  await settle(page);
  await picture(page, testInfo, "journal-picture");
  const dialog = await openViewer(page);
  // Fitted: the whole picture is inside the stage, and every control is on screen and big enough.
  expect(await percent(dialog)).toBeLessThanOrEqual(100);
  for (const b of await dialog.getByRole("button").all()) {
    const box = await b.boundingBox();
    expect(box.width, "viewer button too narrow").toBeGreaterThanOrEqual(44);
    expect(box.height, "viewer button too short").toBeGreaterThanOrEqual(44);
    await expectInsideViewport(page, b, "a viewer button");
  }
  await expect(dialog.getByRole("button", { name: "Close" })).toBeFocused();
  await picture(page, testInfo, "viewer");
});

// Mouse and keyboard behaviour; one desktop size is enough.
test.describe("with a mouse", () => {
  test.beforeEach(({}, testInfo) => {
    test.skip(testInfo.project.name !== "laptop-1366x768", "runs once, at the laptop size");
  });

  test("wheel zooms around the pointer, drag pans, double-click swaps fit and real size", async ({ page }, testInfo) => {
    await openPicturePage(page, testInfo);
    const dialog = await openViewer(page);
    const img = dialog.locator("img");
    const fit = await percent(dialog);
    const box0 = await img.boundingBox();
    // Wheel up over a spot left of centre: bigger, and the picture grows away from that spot.
    const spot = { x: box0.x + box0.width * 0.25, y: box0.y + box0.height * 0.5 };
    await page.mouse.move(spot.x, spot.y);
    await page.mouse.wheel(0, -400);
    await expect.poll(() => percent(dialog)).toBeGreaterThan(fit);
    await page.mouse.wheel(0, -1200);
    const zoomed = await img.boundingBox();
    expect(zoomed.width).toBeGreaterThan(box0.width * 2);
    // The picture point that was under the pointer (a quarter of the way across) is still there.
    expect(Math.abs(zoomed.x + zoomed.width * 0.25 - spot.x)).toBeLessThan(3);
    // Drag: the picture follows the mouse.
    await page.mouse.down();
    await page.mouse.move(spot.x + 150, spot.y + 60, { steps: 5 });
    await page.mouse.up();
    const dragged = await img.boundingBox();
    expect(Math.round(dragged.x - zoomed.x)).toBe(150);
    expect(Math.round(dragged.y - zoomed.y)).toBe(60);
    // Fit button, then double-click for real size, then double-click back.
    await dialog.getByRole("button", { name: "Fit" }).click();
    await expect.poll(() => percent(dialog)).toBe(fit);
    await page.mouse.dblclick(spot.x, spot.y);
    await expect.poll(() => percent(dialog)).toBe(100);
    await page.mouse.dblclick(spot.x, spot.y);
    await expect.poll(() => percent(dialog)).toBe(fit);
  });

  test("keys zoom, pan and close; focus stays inside and goes back to the picture", async ({ page }, testInfo) => {
    await openPicturePage(page, testInfo);
    const dialog = await openViewer(page);
    const img = dialog.locator("img");
    const fit = await percent(dialog);
    await page.keyboard.press("+");
    await expect.poll(() => percent(dialog)).toBeGreaterThan(fit);
    await page.keyboard.press("1");
    await expect.poll(() => percent(dialog)).toBe(100);
    const before = await img.boundingBox();
    await page.keyboard.press("ArrowRight");
    await expect.poll(async () => Math.round((await img.boundingBox()).x - before.x)).toBe(-96);
    await page.keyboard.press("-");
    await expect.poll(() => percent(dialog)).toBeLessThan(100);
    await page.keyboard.press("0");
    await expect.poll(() => percent(dialog)).toBe(fit);
    // Tab never leaves the viewer.
    for (let i = 0; i < 8; i++) {
      await page.keyboard.press("Tab");
      expect(await dialog.evaluate((el) => el.contains(document.activeElement))).toBe(true);
    }
    // The deck's own number shortcuts must not switch tabs behind the viewer.
    await expect(page.locator("#ftd-tab-journal")).toHaveAttribute("aria-selected", "true");
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(zoomButton(page)).toBeFocused();
  });

  test("the wheel reaches page tabs that run off the edge", async ({ page }, testInfo) => {
    await openPicturePage(page, testInfo);
    const tabs = page.getByRole("tablist", { name: "Pages" });
    const last = tabs.getByRole("tab", { name: PAGES.at(-1).name });
    expect(await tabs.evaluate((el) => el.scrollWidth > el.clientWidth), "the tabs overflow in this test").toBe(true);
    await expect(last).not.toBeInViewport();
    await tabs.hover();
    for (let i = 0; i < 12; i++) await page.mouse.wheel(0, 240);
    await expect(last).toBeInViewport();
    expect(await tabs.evaluate((el) => el.scrollLeft)).toBeGreaterThan(0);
    // With a mouse the strip also shows its scrollbar.
    expect(await tabs.evaluate((el) => getComputedStyle(el).scrollbarWidth)).toBe("thin");
  });

  test("a picture inside page text opens in the viewer at its full-size address", async ({ page }, testInfo) => {
    await openJournals(page, testInfo);
    await page.getByRole("navigation", { name: "Journals" }).getByRole("button", { name: /Chapter 1/ }).click();
    const inText = page.locator(".prose-fvtt img[data-zoom]");
    await expect(inText).toBeVisible();
    await inText.focus();
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog", { name: /full size/ });
    await expect(dialog.getByLabel(/^Zoom \d+ percent$/)).toBeVisible();
    const src = await dialog.locator("img").getAttribute("src");
    expect(src, "the viewer loads the original, not the relay thumbnail").not.toMatch(/^\/img\?/);
    expect(src).toMatch(/cave\.webp$/);
    await page.keyboard.press("Escape");
    await expect(inText).toBeFocused();
  });
});
