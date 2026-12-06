import { defineConfig, devices } from "@playwright/test";

// E2E against the app on made-up data (dev/mock), so no real account is needed.
export default defineConfig({
  testDir: "e2e",
  use: { baseURL: "http://localhost:8090", ...devices["iPhone 13"], browserName: "chromium", channel: "chrome" },
  webServer: { command: "npm run dev:mock", url: "http://localhost:8090", reuseExistingServer: true },
});
