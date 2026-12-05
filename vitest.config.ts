import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["apps/web/src/**/*.test.{ts,tsx}", "apps/desktop/src/**/*.test.ts"],
    environment: "node",
  },
});
