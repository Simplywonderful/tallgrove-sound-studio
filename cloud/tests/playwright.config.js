import { defineConfig } from "@playwright/test";
// One at a time with long waits: making a sound can take a minute when the PC is busy.
export default defineConfig({ testDir: ".", testMatch: "*.spec.js", workers: 1, timeout: 240_000, expect: { timeout: 90_000 }, reporter: "list", outputDir: "../../test-results",
  use: { baseURL: "http://localhost:4394", actionTimeout: 60_000, viewport: { width: 1280, height: 900 }, launchOptions: { args: ["--autoplay-policy=no-user-gesture-required", "--mute-audio"] } },
  webServer: { command: "node cloud/tests/serve.js", cwd: "../..", url: "http://localhost:4394/", timeout: 90_000, reuseExistingServer: false } });
