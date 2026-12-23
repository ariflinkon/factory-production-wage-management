import { defineConfig } from "vitest/config";
const db = "localhost:5432/karkhana_test";
export default defineConfig({ test: {
  globalSetup: "./test/setup.ts", testTimeout: 60_000, hookTimeout: 120_000, maxWorkers: 3,
  env: { DATABASE_APP_URL: `postgresql://karkhana_app:karkhana_app@${db}`, DATABASE_PLATFORM_URL: `postgresql://karkhana_platform:karkhana_platform@${db}`, DATABASE_OWNER_URL: `postgresql://karkhana_owner:karkhana_owner@${db}`, STORAGE_DIR: "/tmp/karkhana-test-storage", GECKOX_URL: "http://127.0.0.1:4999", GECKOX_TOOL_SECRET: "test-secret", APP_URL: "http://localhost:4000" },
} });
