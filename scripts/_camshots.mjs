// Pictures from any camera position: node scripts/_camshots.mjs outdir url "name:x,y,z:lx,ly,lz" ...
import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";
const [dir, url, ...specs] = process.argv.slice(2);
mkdirSync(dir, { recursive: true });
const b = await chromium.launch({ channel: "chrome", args: ["--use-angle=d3d11", "--ignore-gpu-blocklist"] });
const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
p.on("pageerror", (e) => console.log("ERR", e.message));
await p.goto(url);
await p.waitForSelector('[data-testid="hotel-viewer"][data-ready="true"]', { timeout: 300000 });
await p.waitForTimeout(4000);
for (const s of specs) {
  const [name, a, c] = s.split(":"); const pos = a.split(",").map(Number), look = c.split(",").map(Number);
  await p.evaluate(([q, l]) => window.__hotel.cam(q, l, 60), [pos, look]);
  await p.waitForTimeout(1500);
  await p.locator('[data-testid="hotel-viewer"] canvas').screenshot({ path: `${dir}/${name}.png` });
}
await b.close();
