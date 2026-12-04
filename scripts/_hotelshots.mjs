import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
const [dir, ...views] = process.argv.slice(2);
mkdirSync(dir, { recursive: true });
const browser = await chromium.launch({ channel: "chrome", args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const errors = []; page.on("pageerror", (e) => errors.push(e.message)); page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
await page.goto("http://localhost:4321/studio/hotel/");
await page.waitForSelector('[data-testid="hotel-viewer"][data-ready="true"]', { timeout: 120000 });
await page.waitForTimeout(5000);
for (const v of views) {
  await page.evaluate((id) => window.__hotel.setView(id), v);
  await page.evaluate(() => { const b = document.querySelector('[data-testid="hotel-spin"]'); if (b && b.getAttribute("aria-pressed") === "true") b.click(); });
  await page.waitForTimeout(4500);
  const png = await page.evaluate(() => window.__hotel.snapshot());
  writeFileSync(`${dir}/${v}.png`, Buffer.from(png.split(",")[1], "base64"));
}
console.log("errors", JSON.stringify(errors.slice(0, 6)));
await browser.close();
