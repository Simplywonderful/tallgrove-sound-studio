import { defineConfig } from "@playwright/test";
// Long waits on purpose: making a sound can take a minute when the PC is busy. The checks are about results, not speed.
export default defineConfig({
  testDir: "e2e", workers: 1, timeout: 240_000, expect: { timeout: 90_000 }, reporter: "list",
  use: { baseURL: "http://localhost:4393", actionTimeout: 90_000, viewport: { width: 1280, height: 900 }, launchOptions: { args: ["--autoplay-policy=no-user-gesture-required", "--mute-audio"] } },
  webServer: { command: "node server.js", url: "http://localhost:4393/api/status", env: { PORT: "4393", STUDIO_DATA: "test-results/data", HF_TOKEN: "", ACE_FREE_URL: "http://127.0.0.1:9" }, reuseExistingServer: false },
});
