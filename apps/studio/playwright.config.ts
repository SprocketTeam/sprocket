import { defineConfig } from "@playwright/test";

// Drives an installed Chromium instead of downloading one; set SPROCKET_BROWSER to use another.
const browser = process.env.SPROCKET_BROWSER ?? "/Applications/Helium.app/Contents/MacOS/Helium";

export default defineConfig({
  testDir: "e2e",
  testMatch: "*.e2e.ts",
  timeout: 60_000,
  expect: { timeout: 15_000 },
  fullyParallel: true,
  reporter: "list",
  use: {
    baseURL: "http://localhost:3001",
    launchOptions: { executablePath: browser },
    viewport: { width: 1400, height: 900 },
  },
  webServer: [
    { command: "vp dev", cwd: "../site", url: "http://localhost:3000", reuseExistingServer: true },
    { command: "vp dev", url: "http://localhost:3001", reuseExistingServer: true },
  ],
});
