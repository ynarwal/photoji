import { defineConfig, devices } from "@playwright/test";
import base from "./playwright.config";

const HOUR_MS = 60 * 60_000;

export default defineConfig({
  ...base,
  testDir: "bench",
  testMatch: "*.bench.ts",
  timeout: 2 * HOUR_MS,
  workers: 1,
  reporter: "list",
  use: { ...base.use, trace: "off", actionTimeout: 60_000 },
  projects: [{ name: "computer", use: { ...devices["Desktop Chrome"], channel: "chromium" } }],
});
