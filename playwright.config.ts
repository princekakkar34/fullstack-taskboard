import { defineConfig } from "@playwright/test";

const PORT = 3100; // not 3000, so a running `npm run dev` can never be mistaken for the app under test

export default defineConfig({
  testDir: "e2e",
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  retries: process.env.CI ? 1 : 0,
  timeout: 45_000,
  expect: { timeout: 10_000 }, // a sleeping hosted database can take a few seconds to wake
  use: { baseURL: `http://localhost:${PORT}`, trace: "retain-on-failure" },
  // Tests run against the real thing: built React app served by Express, talking to Postgres.
  // Locally Playwright builds first (CI already did) and always starts its own fresh server.
  // DOTENV_CONFIG_PATH lets the server read server/.env for DATABASE_URL when you run this locally.
  webServer: {
    command: process.env.CI ? "npm start" : "npm run build && npm start",
    url: `http://localhost:${PORT}/api/health`,
    reuseExistingServer: false,
    timeout: 120_000,
    env: {
      ...(process.env as Record<string, string>),
      PORT: String(PORT),
      AUTH_RATE_LIMIT: "1000",
      DOTENV_CONFIG_PATH: "server/.env",
    },
  },
});
