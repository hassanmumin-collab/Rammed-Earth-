import { chromium } from "@playwright/test";
const browser = await chromium.launch({ channel: "chrome", args: ["--use-angle=d3d11", "--ignore-gpu-blocklist", "--enable-gpu-rasterization", "--disable-background-timer-throttling", "--disable-renderer-backgrounding"] });
const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
page.on("pageerror", (e) => console.log("ERR", e.message.slice(0, 300)));
page.on("console", (m) => { if (m.type() === "error") console.log("CON", m.text().slice(0, 300)); });
await page.goto("http://localhost:4410/studio/record/");
await page.waitForSelector('[data-testid="hotel-viewer"][data-ready="true"]', { timeout: 300000 });
await page.waitForTimeout(3000);
await page.getByTestId("hotel-record-hd").click();
for (let k = 0; k < 70; k++) { await page.waitForTimeout(15000); console.log(k, await page.getByTestId("hotel-record-status").innerText(),JSON.stringify(await page.evaluate(() => { const s = window.__hotel.state(); return { stop: s.stop, phase: s.phase, playing: s.playing, fade: s.fade, cam: s.camera.map((v) => +v.toFixed(1)) }; }))); }
await browser.close();
