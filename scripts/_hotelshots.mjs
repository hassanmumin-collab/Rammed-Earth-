// Saves stills of the hotel tour. Usage: node scripts/_hotelshots.mjs outdir spec...   spec = "7" (stand at stop 7) or "5@0.4" (stop 5, 40% along its path)
import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
const [dir, ...specs] = process.argv.slice(2);
mkdirSync(dir, { recursive: true });
const browser = await chromium.launch({ channel: "chrome", args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const errors = []; page.on("pageerror", (e) => errors.push(e.message)); page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
await page.goto(process.env.URL ?? "http://localhost:4321/studio/hotel/");
await page.waitForSelector('[data-testid="hotel-viewer"][data-ready="true"]', { timeout: 240000 });
await page.waitForTimeout(5000);
for (const sp of specs) {
  const [i, t] = sp.split("@");
  if (t === undefined) await page.evaluate((n) => window.__hotel.jump(Number(n)), i); else await page.evaluate(([n, u]) => window.__hotel.at(Number(n), Number(u), "move"), [i, t]);
  await page.waitForTimeout(3500);
  const png = await page.evaluate(() => window.__hotel.snapshot());
  writeFileSync(`${dir}/${sp.replace("@", "_")}.png`, Buffer.from(png.split(",")[1], "base64"));
}
console.log("errors", JSON.stringify(errors.slice(0, 6)));
await browser.close();
