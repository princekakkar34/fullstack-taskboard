import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    env: {
      JWT_SECRET: "test-secret-test-secret",
      NODE_ENV: "test",
      // Only GitHub is "configured" in tests; the provider's own servers are faked in oauth.test.ts.
      BASE_URL: "http://localhost:5173",
      GITHUB_CLIENT_ID: "test-client-id",
      GITHUB_CLIENT_SECRET: "test-client-secret",
      GOOGLE_CLIENT_ID: "",
      GOOGLE_CLIENT_SECRET: "",
    },
    fileParallelism: false, // tests share one database
  },
});
