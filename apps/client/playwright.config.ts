/**
 * Playwright smoke config (#11).
 *
 * Deliberately separate from the hermetic vitest pipeline: browsers are
 * not guaranteed on every machine, so E2E runs via `npm run test:e2e`
 * (and its own CI job) while `npm test` stays the merge gate.
 *
 * Local: PLAYWRIGHT_CHANNEL=chrome uses the installed Google Chrome
 * (bundled Chromium is not downloaded by npm install under this repo's
 * script policy). CI: install the bundled Chromium instead
 * (`npx playwright install --with-deps chromium`) and leave the env unset.
 */
import { defineConfig } from "@playwright/test";
import { E2E_API_PORT, E2E_CLIENT_PORT } from "./e2e/support/constants.js";

const channel = process.env.PLAYWRIGHT_CHANNEL || undefined;

export default defineConfig({
  testDir: "./e2e",
  testMatch: "**/*.spec.ts",
  globalSetup: "./e2e/global-setup.ts",
  globalTeardown: "./e2e/global-teardown.ts",
  fullyParallel: false,
  workers: 1,
  timeout: 180_000,
  expect: { timeout: 15_000 },
  reporter: process.env.CI ? "line" : "list",
  use: {
    baseURL: `http://127.0.0.1:${E2E_CLIENT_PORT}`,
    ...(channel ? { channel } : {}),
    trace: "retain-on-failure",
  },
  webServer: {
    command: `npm run dev -- --port ${E2E_CLIENT_PORT} --host 127.0.0.1`,
    url: `http://127.0.0.1:${E2E_CLIENT_PORT}`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    env: {
      // Process env beats the local apps/client/.env in Vite resolution.
      VITE_API_BASE_URL: `http://127.0.0.1:${E2E_API_PORT}/api/v1`,
    },
  },
});
