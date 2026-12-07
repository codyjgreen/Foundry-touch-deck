// Takes the wiki screenshots from the wiki demo. Start the demo first (see README.md in this folder),
// then: node scripts/wiki-shots/shoot.mjs   Pictures go to docs/wiki/images.
import { chromium } from "@playwright/test";
const BASE = `http://127.0.0.1:${process.env.FTD_VISUAL_PORT || 39301}`;
const OUT = new URL("../../docs/wiki/images/", import.meta.url).pathname.replace(/^\/([A-Z]:)/, "$1");
const ONLY = process.env.ONLY?.split(",");

const browser = await chromium.launch();
async function device(width, height, scale) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: scale, colorScheme: "dark" });
  const page = await ctx.newPage();
  await page.route((url) => url.hostname !== "127.0.0.1", (r) => r.abort());
  await page.addInitScript(() => { localStorage.setItem("ftd.installHint", "hidden"); localStorage.setItem("ftd.theme", "dark"); });
  return { ctx, page };
}
async function signIn(page) {
  await page.goto(BASE);
  for (const d of "424242") await page.getByRole("button", { name: d, exact: true }).click();
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.locator("header").filter({ hasText: "Sunken Keep" }).waitFor({ timeout: 20000 });
  await page.waitForTimeout(1000);
}
async function tab(page, id) { await page.locator(`#ftd-tab-${id}`).click(); await page.waitForTimeout(1200); }
async function shot(page, name) {
  if (ONLY && !ONLY.includes(name)) return;
  await page.screenshot({ path: `${OUT}${name}.png` });
  console.log("saved", name);
}
async function step(name, fn) { try { await fn(); } catch (e) { console.log(`skipped ${name}: ${e.message.split("\n")[0]}`); } }

/** A red route to the inner chamber with an arrow head, and a ring around where the goblins wait. */
async function sketchDemo(page) {
  // Start from a clean map (an earlier picture may have drawn on it): hold "clear sketches".
  const clear = page.getByRole("button", { name: /clear sketches/i }).first();
  await clear.scrollIntoViewIfNeeded();
  const c = await clear.boundingBox();
  await page.mouse.move(c.x + c.width / 2, c.y + c.height / 2); await page.mouse.down();
  await page.waitForTimeout(1800); await page.mouse.up(); await page.waitForTimeout(1200);
  await page.locator("canvas").last().scrollIntoViewIfNeeded();
  const box = await page.locator("canvas").last().boundingBox();
  const at = (fx, fy) => [box.x + box.width * fx, box.y + box.height * fy];
  async function stroke(points) {
    await page.mouse.move(...at(...points[0])); await page.mouse.down();
    for (const p of points.slice(1)) await page.mouse.move(...at(...p), { steps: 8 });
    await page.mouse.up(); await page.waitForTimeout(300);
  }
  // A red route from the entrance to the inner chamber, ending in an arrow head.
  await stroke([[0.44, 0.95], [0.45, 0.75], [0.48, 0.6], [0.55, 0.5], [0.6, 0.4]]);
  await stroke([[0.57, 0.38], [0.6, 0.4], [0.585, 0.45]]);
  // A yellow ring around the spot the goblins wait.
  await page.locator("button[aria-label*='ellow' i], button[title*='ellow' i]").first().click().catch(() => {});
  const ring = Array.from({ length: 17 }, (_, i) => [0.62 + 0.05 * Math.cos(i * Math.PI / 8), 0.3 + 0.08 * Math.sin(i * Math.PI / 8)]);
  await stroke(ring);
}

// Phone, portrait.
{
  const { ctx, page } = await device(390, 844, 2);
  await step("pairing", async () => {
    await page.goto(BASE);
    await page.getByRole("button", { name: "4", exact: true }).waitFor();
    for (const d of "42") await page.getByRole("button", { name: d, exact: true }).click();
    await shot(page, "pairing-phone");
  });
  await signIn(page);
  await step("deck", async () => { await tab(page, "deck"); await shot(page, "deck-phone"); });
  await step("party", async () => { await tab(page, "party"); await shot(page, "party-phone"); });
  await step("rolls", async () => { await tab(page, "rolls"); await shot(page, "rolls-phone"); });
  await step("sketch", async () => {
    await tab(page, "scene"); await page.getByText("Sketch", { exact: true }).first().click(); await page.waitForTimeout(2000);
    await sketchDemo(page);
    await page.evaluate(() => document.querySelector("#ftd-panel")?.scrollTo(0, 0)); await page.waitForTimeout(500);
    await shot(page, "sketch-phone");
  });
  await step("doors", async () => { await tab(page, "scene"); await page.getByRole("tab", { name: "Doors" }).click().catch(() => page.getByText("Doors", { exact: true }).first().click()); await page.waitForTimeout(800); await shot(page, "scene-doors-phone"); });
  await ctx.close();
}

// Tablet, landscape.
{
  const { ctx, page } = await device(1180, 820, 1.5);
  await signIn(page);
  await step("deck", async () => { await tab(page, "deck"); await shot(page, "deck-tablet"); });
  await step("traps", async () => { if (process.env.WIKI_TRAPS) { await tab(page, "party"); await shot(page, "traps-tablet"); } });
  await step("token", async () => { await tab(page, "token"); await shot(page, "token-tablet"); });
  await step("sketch", async () => {
    // A little taller so the hint under the map fits, and a few strokes so the map isn't bare.
    await page.setViewportSize({ width: 1180, height: 900 });
    await tab(page, "scene"); await page.getByText("Sketch", { exact: true }).first().click(); await page.waitForTimeout(2000);
    await sketchDemo(page);
    // Scroll the page (not the map) to the end so the hint under the map clears the action bar.
    await page.mouse.move(200, 160); await page.mouse.wheel(0, 400);
    await page.waitForTimeout(800);
    await shot(page, "sketch-tablet");
    await page.setViewportSize({ width: 1180, height: 820 });
  });
  await step("journal", async () => {
    await tab(page, "journal");
    await page.getByText("Chapter 1", { exact: true }).first().click(); await page.waitForTimeout(1500);
    await shot(page, "journal-tablet");
  });
  await step("edit", async () => {
    await tab(page, "deck");
    await page.locator("button[title*='dit'], button[aria-label*='dit']").first().click(); await page.waitForTimeout(1200);
    await shot(page, "edit-tablet");
    await page.keyboard.press("Escape");
  });
  await step("status", async () => {
    await page.reload(); await page.locator("header").filter({ hasText: "Sunken Keep" }).waitFor();
    await page.locator("button[title='Status, activity and debug report']").click(); await page.waitForTimeout(1500);
    await shot(page, "status-tablet");
  });
  await ctx.close();
}
await browser.close();
