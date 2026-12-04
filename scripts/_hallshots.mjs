// Saves stills of the hall tour: node scripts/_hallshots.mjs outdir stopIndex...   (stands at each place)
import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
const [dir, ...idx] = process.argv.slice(2);
mkdirSync(dir, { recursive: true });
const browser = await chromium.launch({ channel: "chrome", args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const errors = []; page.on("pageerror", (e) => errors.push(e.message)); page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
await page.goto("http://localhost:4321/studio/meeting-hall/");
await page.waitForSelector('[data-testid="viewer"][data-ready="true"]', { timeout: 120000 });
await page.waitForTimeout(5000);
for (const i of idx) {
  await page.evaluate((n) => window.__viewer.jump(Number(n)), i);
  await page.waitForTimeout(4000);
  const png = await page.evaluate(() => window.__viewer.snapshot());
  writeFileSync(`${dir}/stop${i}.png`, Buffer.from(png.split(",")[1], "base64"));
}
console.log("errors", JSON.stringify(errors.slice(0, 6)));
await browser.close();
