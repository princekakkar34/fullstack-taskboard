import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "e2e",
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: { baseURL: "http://localhost:3000", trace: "retain-on-failure" },
  // Tests run against the real thing: built React app served by Express, talking to Postgres.
  // Build first (`npm run build`). Locally DOTENV_CONFIG_PATH lets the server read server/.env.
  webServer: {
    command: "npm start",
    url: "http://localhost:3000/api/health",
    reuseExistingServer: !process.env.CI,
    env: { ...(process.env as Record<string, string>), DOTENV_CONFIG_PATH: "server/.env" },
  },
});
