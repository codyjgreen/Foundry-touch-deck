// Screenshot and layout checks for every main screen, at each size in playwright.config.mjs.
// Run: npm run test:visual            Accept new pictures: npm run test:visual:update
import fs from "node:fs";
import path from "node:path";
import { test, expect } from "@playwright/test";
import { NOW } from "./shared.mjs";

const TABS = [
  ["deck", "Deck"],
  ["token", "Token"],
  ["scene", "Scene"],
  ["party", "Party"],
  ["rolls", "Rolls"],
];

/** Everything that would otherwise differ from run to run, pinned before the app starts. */
async function freeze(page, testInfo, { tab = "deck" } = {}) {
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

async function settle(page) {
  await page.evaluate(() => document.fonts.ready);
  await page.waitForLoadState("networkidle");
}

async function openTab(page, testInfo, tab) {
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
async function picture(page, testInfo, name, options = {}) {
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
async function expectNoSidewaysScroll(page) {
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

async function expectInsideViewport(page, locator, what) {
  const box = await locator.boundingBox();
  const view = page.viewportSize();
  expect(box, `${what} is not on the page`).not.toBeNull();
  expect(box.x, `${what} runs off the left edge`).toBeGreaterThanOrEqual(0);
  expect(box.y, `${what} runs off the top edge`).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width, `${what} runs off the right edge`).toBeLessThanOrEqual(view.width + 0.5);
  expect(box.y + box.height, `${what} runs off the bottom edge`).toBeLessThanOrEqual(view.height + 0.5);
}

for (const [tab, label] of TABS) {
  test(`${label} screen`, async ({ page }, testInfo) => {
    await openTab(page, testInfo, tab);
    await expectNoSidewaysScroll(page);
    await picture(page, testInfo, tab);
  });
}

test("main tabs are big enough to tap (44px)", async ({ page }, testInfo) => {
  await openTab(page, testInfo, "deck");
  const tabs = page.locator('[role="tab"][id^="ftd-tab-"]');
  await expect(tabs).toHaveCount(6);
  for (const t of await tabs.all()) {
    const box = await t.boundingBox();
    const name = await t.getAttribute("aria-label");
    expect(box.width, `${name} tab is too narrow to tap`).toBeGreaterThanOrEqual(44);
    expect(box.height, `${name} tab is too short to tap`).toBeGreaterThanOrEqual(44);
  }
});

test("Status drawer", async ({ page }, testInfo) => {
  await openTab(page, testInfo, "deck");
  await page.locator('header button[aria-label*="Open the status page"]').click();
  const drawer = page.getByRole("dialog");
  await expect(drawer).toBeVisible();
  await expect(drawer.locator('section[aria-label="Connection"]')).toContainText("Connected");
  await settle(page);
  await expectInsideViewport(page, drawer, "the Status drawer");
  await picture(page, testInfo, "status", {
    // Version numbers change with every release, the ping time with every run, and the activity
    // list with whatever the tests did before this one.
    mask: [
      drawer.locator('section[aria-label="Connection"] .ruled'),
      drawer.locator('section[aria-label="Versions"]'),
      drawer.locator('section[aria-label="Activity"]'),
    ],
  });
});

test.describe("signed out", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("Login screen", async ({ page }, testInfo) => {
    await freeze(page, testInfo);
    await page.goto("/");
    const signIn = page.getByRole("button", { name: "Sign in" });
    await expect(signIn).toBeVisible();
    await settle(page);
    // The whole keypad has to fit, most of all on a phone held sideways.
    await expectInsideViewport(page, signIn, "the Sign in button");
    await expectInsideViewport(page, page.getByLabel("PIN"), "the PIN field");
    const m = await page.evaluate(() => ({ doc: document.documentElement.scrollWidth, inner: window.innerWidth }));
    expect(m.doc, "the login screen scrolls sideways").toBeLessThanOrEqual(m.inner);
    await picture(page, testInfo, "login");
  });
});

// The narrowest phone still sold (320px wide). Layout checks only; run once, not per project.
test.describe("320px phone", () => {
  test.use({ viewport: { width: 320, height: 568 } });
  test.beforeEach(({}, testInfo) => {
    test.skip(testInfo.project.name !== "phone-360x800", "runs once, in the first phone project");
  });

  test("menus stay on screen", async ({ page }, testInfo) => {
    await openTab(page, testInfo, "deck");
    await page.getByRole("button", { name: "Edit deck" }).click();
    const openers = page.locator('main button[aria-haspopup="menu"]');
    expect(await openers.count(), "the edit bar has menus").toBeGreaterThan(0);
    for (const opener of await openers.all()) {
      await opener.click();
      const menu = page.getByRole("menu");
      await expect(menu).toBeVisible();
      const box = await menu.boundingBox();
      expect(box.x, "menu runs off the left edge").toBeGreaterThanOrEqual(0);
      expect(box.x + box.width, "menu runs off the right edge").toBeLessThanOrEqual(320);
      // The menu takes the focus a moment after it opens; Escape only closes it from then on.
      await expect(menu.getByRole("menuitem").first()).toBeFocused();
      await page.keyboard.press("Escape");
      await expect(menu).toBeHidden();
    }
    await expectNoSidewaysScroll(page);
  });

  for (const [tab, label] of TABS) {
    test(`${label} screen does not scroll sideways`, async ({ page }, testInfo) => {
      await openTab(page, testInfo, tab);
      await expectNoSidewaysScroll(page);
    });
  }
});
