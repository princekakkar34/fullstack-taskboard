import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    env: { JWT_SECRET: "test-secret-test-secret", NODE_ENV: "test" },
    fileParallelism: false, // tests share one database
  },
});
