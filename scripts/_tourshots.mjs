// Saves still frames of the tour at the given times (seconds): node scripts/_tourshots.mjs outdir 13 40 ...
import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
const [dir, ...secs] = process.argv.slice(2);
mkdirSync(dir, { recursive: true });
const browser = await chromium.launch({ channel: "chrome", args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const errors = []; page.on("pageerror", (e) => errors.push(e.message));
await page.goto("http://localhost:4321/studio/meeting-hall/");
await page.waitForSelector('[data-testid="viewer"][data-ready="true"]', { timeout: 90000 });
await page.waitForTimeout(4000);
const dur = await page.evaluate(() => 0 + (window.__viewer && 65));
for (const s of secs) {
  const png = await page.evaluate(async (t) => window.__viewer.renderFrame(t / 69, "tour"), Number(s));
  writeFileSync(`${dir}/t${s}.png`, Buffer.from(png.split(",")[1], "base64"));
}
console.log("errors", JSON.stringify(errors.slice(0, 5)));
await browser.close();
