// Quick tests of pure code only: no site build, no browser. Run: pnpm exec playwright test -c playwright.unit.config.ts
import { defineConfig } from "@playwright/test";
export default defineConfig({ testDir: "tests", testMatch: ["hotel.spec.ts", "hall.spec.ts", "campus.spec.ts", "room.spec.ts"], workers: 1, reporter: "list" });

