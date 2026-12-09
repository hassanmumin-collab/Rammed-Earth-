// Plays the tour video on the 3D page and saves still frames at the given fractions of its length: node scripts/_videoframes.mjs outdir 0.05 0.1 ...
import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
const [dir, ...fr] = process.argv.slice(2);
mkdirSync(dir, { recursive: true });
const browser = await chromium.launch({ channel: "chrome" });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
await page.goto(process.env.URL ?? "http://localhost:4321/studio/campus/");
const v = page.locator("video");
await page.waitForFunction(() => document.querySelector("video")?.readyState >= 1, null, { timeout: 120000 });
const dur = await page.evaluate(() => document.querySelector("video").duration);
console.log("duration", dur.toFixed(1), "s");
for (const f of fr) {
  await page.evaluate((t) => new Promise((res) => { const el = document.querySelector("video"); el.onseeked = () => res(); el.currentTime = t; }), dur * Number(f));
  await page.waitForTimeout(700);
  await v.screenshot({ path: `${dir}/v_${String(f).replace(".", "_")}.png` });
}
await browser.close();
