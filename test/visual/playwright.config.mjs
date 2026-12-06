// Screenshot checks for the deck at the screen sizes people really use. See README, "Visual checks".
import path from "node:path";
import { defineConfig } from "@playwright/test";
import { HERE, ROOT, BASE_URL, AUTH_FILE } from "./shared.mjs";

const CI = !!process.env.CI;

/** One project per screen. `textSize` is the Appearance > Text size setting (1 = 100%). */
const SCREENS = [
  { name: "phone-360x800", width: 360, height: 800 },
  { name: "phone-landscape-915x412", width: 915, height: 412 },
  { name: "tablet-768x1024", width: 768, height: 1024 },
  { name: "laptop-1366x768", width: 1366, height: 768 },
  { name: "ultrawide-2560x1080", width: 2560, height: 1080 },
  { name: "phone-412x915-large-text", width: 412, height: 915, textSize: 1.25 },
];

export default defineConfig({
  testDir: HERE,
  testMatch: "*.spec.mjs",
  outputDir: path.join(ROOT, "test-results", "visual"),
  // Goldens are kept per operating system because text is drawn a little differently on each.
  // Only the linux folder is committed (CI runs on Linux); see test/visual/.gitignore.
  snapshotPathTemplate: "{testDir}/__screenshots__/{platform}/{projectName}/{arg}{ext}",
  // One relay and one fake world are shared, so the screens are visited one at a time.
  fullyParallel: false,
  workers: 1,
  forbidOnly: CI,
  retries: CI ? 1 : 0,
  timeout: 45_000,
  reporter: CI
    ? [["github"], ["list"], ["html", { open: "never", outputFolder: path.join(ROOT, "test-results", "visual-report") }]]
    : [["list"]],
  expect: {
    timeout: 10_000,
    toHaveScreenshot: {
      // Up to 1% of the pixels may differ: enough to ignore font smoothing between machines, far
      // less than a moved, missing or clipped control changes.
      maxDiffPixelRatio: 0.01,
      animations: "disabled",
      caret: "hide",
      scale: "css",
      stylePath: path.join(HERE, "screenshot.css"),
    },
  },
  use: {
    baseURL: BASE_URL,
    storageState: AUTH_FILE,
    colorScheme: "dark",
    reducedMotion: "reduce",
    locale: "en-US",
    timezoneId: "UTC",
    deviceScaleFactor: 1,
    trace: CI ? "retain-on-failure" : "off",
  },
  webServer: {
    command: "node test/visual/serve.mjs",
    cwd: ROOT,
    url: BASE_URL,
    reuseExistingServer: false,
    timeout: 60_000,
    stdout: "ignore",
  },
  projects: [
    { name: "setup", testMatch: "auth.setup.mjs", use: { storageState: { cookies: [], origins: [] }, viewport: { width: 768, height: 1024 } } },
    ...SCREENS.map((s) => ({
      name: s.name,
      dependencies: ["setup"],
      metadata: { textSize: s.textSize ?? 1 },
      use: { browserName: "chromium", viewport: { width: s.width, height: s.height } },
    })),
  ],
});
