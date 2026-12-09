import { chromium } from "@playwright/test";
const browser = await chromium.launch({ channel: "chrome", args: ["--use-angle=d3d11", "--ignore-gpu-blocklist"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
await page.goto("http://localhost:4321/studio/campus/");
await page.waitForSelector('[data-testid="hotel-viewer"][data-ready="true"]', { timeout: 300000 });
await page.waitForTimeout(4000);
for (const n of [1, 2, 4, 1, 2]) {
  await page.evaluate((n) => window.__hotel.jump(n), n);
  for (const w of [500, 1500, 3000]) { await page.waitForTimeout(w === 500 ? 500 : w - (w === 1500 ? 500 : 1500)); const st = await page.evaluate(() => window.__hotel.state()); console.log("jump", n, "after", w, "ms: stop", st.stop, "phase", st.phase, "camera", st.camera.map((x) => +x.toFixed(1)).join(",")); }
}
await browser.close();
