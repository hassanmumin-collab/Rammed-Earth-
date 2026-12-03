import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "tests",
  // Always build fresh and use a private port, so tests can never run against a stale server.
  webServer: { command: "pnpm build && node scripts/serve-dist.mjs 4322", url: "http://localhost:4322", reuseExistingServer: false, timeout: 180_000 },
  // Software WebGL so the 3D viewer renders in headless Chrome.
  use: { baseURL: "http://localhost:4322", launchOptions: { args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] } },
  projects: [
    { name: "desktop", testIgnore: /perf\.spec\.ts/, use: { ...devices["Desktop Chrome"], channel: "chrome" } },
    { name: "phone", testIgnore: /perf\.spec\.ts/, use: { ...devices["Pixel 7"], channel: "chrome" } },
    // Timing tests wait for the other projects, so the machine is quiet while they measure.
    { name: "perf", testMatch: /perf\.spec\.ts/, dependencies: ["desktop", "phone"], use: { ...devices["Desktop Chrome"], channel: "chrome" } },
  ],
});
