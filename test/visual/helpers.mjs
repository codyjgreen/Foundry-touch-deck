// Shared by the visual specs: pin everything that varies, open a tab, compare pictures, layout rules.
import fs from "node:fs";
import path from "node:path";
import { expect } from "@playwright/test";
import { NOW } from "./shared.mjs";

/** Everything that would otherwise differ from run to run, pinned before the app starts. */
export async function freeze(page, testInfo, { tab = "deck" } = {}) {
  await page.clock.setFixedTime(NOW);
  // The fixture deck names two icons on a made-up Foundry address; nothing may leave this computer.
  await page.route((url) => url.hostname !== "127.0.0.1", (route) => route.abort());
  await page.addInitScript(({ tab, textSize }) => {
    // Same "random" ids every run.
    let seed = 0x2f6e2b1;
    Math.random = () => {
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    let n = 0;
    if (globalThis.crypto) crypto.randomUUID = () => `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`;
    localStorage.setItem("ftd.tab", tab);
    localStorage.setItem("ftd.theme", "dark");
    localStorage.setItem("ftd.look", JSON.stringify({ follow: true, pack: "gm", accent: null, textSize }));
    localStorage.setItem("ftd.installHint", "hidden");
    localStorage.removeItem("ftd.hotbarShort");
    localStorage.removeItem("ftd.hotbarMode");
  }, { tab, textSize: testInfo.project.metadata.textSize ?? 1 });
}

export async function settle(page) {
  await page.evaluate(() => document.fonts.ready);
  await page.waitForLoadState("networkidle");
}

export async function openTab(page, testInfo, tab) {
  await freeze(page, testInfo, { tab });
  await page.goto("/");
  await expect(page.locator("header")).toContainText("Test World", { timeout: 20_000 });
  await expect(page.locator(`#ftd-tab-${tab}`)).toHaveAttribute("aria-selected", "true");
  await settle(page);
}

/**
 * Compare with the golden picture. Goldens exist per operating system and only Linux is committed:
 * on a computer with none yet, the picture check is skipped (with a note) and the layout checks
 * still run. `npm run test:visual:update` makes local ones.
 */
export async function picture(page, testInfo, name, options = {}) {
  const file = testInfo.snapshotPath(`${name}.png`);
  const updating = testInfo.config.updateSnapshots === "all" || testInfo.config.updateSnapshots === "changed";
  const platformDir = path.resolve(path.dirname(file), "..");
  if (!updating && !fs.existsSync(platformDir)) {
    testInfo.annotations.push({ type: "no goldens", description: `No golden pictures for ${process.platform} yet: picture check skipped. Run "npm run test:visual:update" to make them.` });
    return;
  }
  await expect(page).toHaveScreenshot(`${name}.png`, options);
}

/** Nothing may push the page (or the scrolling main area) wider than the screen. */
export async function expectNoSidewaysScroll(page) {
  const m = await page.evaluate(() => {
    const main = document.querySelector("main");
    return {
      doc: document.documentElement.scrollWidth, inner: window.innerWidth,
      main: main ? main.scrollWidth : 0, mainBox: main ? main.clientWidth : 0,
    };
  });
  expect(m.doc, "the page scrolls sideways").toBeLessThanOrEqual(m.inner);
  expect(m.main, "the main area scrolls sideways").toBeLessThanOrEqual(m.mainBox);
}

export async function expectInsideViewport(page, locator, what) {
  const box = await locator.boundingBox();
  const view = page.viewportSize();
  expect(box, `${what} is not on the page`).not.toBeNull();
  expect(box.x, `${what} runs off the left edge`).toBeGreaterThanOrEqual(0);
  expect(box.y, `${what} runs off the top edge`).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width, `${what} runs off the right edge`).toBeLessThanOrEqual(view.width + 0.5);
  expect(box.y + box.height, `${what} runs off the bottom edge`).toBeLessThanOrEqual(view.height + 0.5);
}
