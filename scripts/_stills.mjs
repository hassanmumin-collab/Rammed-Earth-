// Saves still frames of the campus tour. Usage:
//   node scripts/_stills.mjs outdir "stopId:t:phase" "stopId:t:phase" ...   (phase = orbit | move | turn; t is 0..1)
// Stop ids are the campus tour ids (campus, gate, arrival, garden, lobby, kitchen, court, balcony, restaurant, room, bath, hall-outside, ...).
import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
const [dir, ...specs] = process.argv.slice(2);
mkdirSync(dir, { recursive: true });
const url = process.env.URL ?? "http://localhost:4321/studio/record/";
const browser = await chromium.launch({ channel: "chrome", args: ["--use-angle=d3d11", "--ignore-gpu-blocklist", "--enable-gpu-rasterization"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = []; page.on("pageerror", (e) => errors.push(e.message));
await page.goto(url);
await page.waitForSelector('[data-testid="hotel-viewer"][data-ready="true"]', { timeout: 300000 });
await page.waitForTimeout(5000);
const ids = await page.evaluate(() => [...document.querySelectorAll('[data-testid^="hotel-stop-"]')].map((b) => b.getAttribute("data-testid").replace("hotel-stop-", "")));
console.log("stops:", ids.join(", "));
for (const spec of specs) {
  if (spec.startsWith("cam=")) {                                                  // cam=name,x,y,z,tx,ty,tz[,fov]: put the camera anywhere and look at a point
    const [name, ...n] = spec.slice(4).split(","); const v = n.map(Number);
    await page.evaluate((v) => window.__hotel.cam([v[0], v[1], v[2]], [v[3], v[4], v[5]], v[6] ?? 60), v);
    await page.waitForTimeout(2200);
    const png = await page.evaluate(() => window.__hotel.snapshot());
    writeFileSync(`${dir}/${name}.png`, Buffer.from(png.split(",")[1], "base64")); console.log("saved", name); continue;
  }
  const [id, t = "0.5", phase = "move"] = spec.split(":");
  const i = ids.indexOf(id);
  if (i < 0) { console.log("no stop", id); continue; }
  await page.evaluate(([i, t, phase]) => window.__hotel.at(i, Number(t), phase), [i, t, phase]);
  await page.waitForTimeout(1800);
  const png = await page.evaluate(() => window.__hotel.snapshot());
  const name = `${id}_${t}_${phase}.png`.replace(/[^\w.\-]/g, "_");
  writeFileSync(`${dir}/${name}`, Buffer.from(png.split(",")[1], "base64"));
  console.log("saved", name);
}
console.log("errors", JSON.stringify(errors.slice(0, 5)));
await browser.close();
