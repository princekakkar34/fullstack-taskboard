import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react()],
  // In dev, Vite serves the UI and forwards /api to Express, so the browser sees one origin
  // (same as production) and cookies just work.
  server: { port: 5173, proxy: { "/api": "http://localhost:3000" } },
  test: { environment: "jsdom", setupFiles: "./src/setupTests.ts" },
});
