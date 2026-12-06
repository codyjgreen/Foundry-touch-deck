// Signs in once through the real login screen; every other test starts from the saved sign-in.
import fs from "node:fs";
import path from "node:path";
import { test as setup, expect } from "@playwright/test";
import { PIN, AUTH_FILE } from "./shared.mjs";

setup("sign in with the test PIN", async ({ page }) => {
  await page.goto("/");
  for (const digit of PIN) await page.getByRole("button", { name: digit, exact: true }).click();
  await page.getByRole("button", { name: "Sign in" }).click();
  // Signed in and the fake Foundry world is connected.
  await expect(page.locator("header")).toContainText("Test World", { timeout: 20_000 });
  fs.mkdirSync(path.dirname(AUTH_FILE), { recursive: true });
  await page.context().storageState({ path: AUTH_FILE });
});
