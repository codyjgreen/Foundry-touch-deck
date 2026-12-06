// Screenshot and layout checks for every main screen, at each size in playwright.config.mjs.
// Run: npm run test:visual            Accept new pictures: npm run test:visual:update
import { test, expect } from "@playwright/test";
import { freeze, settle, openTab, picture, expectNoSidewaysScroll, expectInsideViewport } from "./helpers.mjs";

const TABS = [
  ["deck", "Deck"],
  ["token", "Token"],
  ["scene", "Scene"],
  ["party", "Party"],
  ["rolls", "Rolls"],
];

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
