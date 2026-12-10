// Saves pictures of a video at given seconds: node scripts/_vidframes.mjs file.mp4 outdir 3 60 200
import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";
const [file, dir, ...secs] = process.argv.slice(2);
mkdirSync(dir, { recursive: true });
const b = await chromium.launch({ channel: "chrome", args: ["--allow-file-access-from-files"] });
const p = await b.newPage({ viewport: { width: 1920, height: 1080 } });
await p.goto("http://localhost:4410/"); await p.setContent(`<body style="margin:0;background:#000"><video id=v src="${file}" muted preload="auto" style="width:1920px;height:1080px"></video></body>`);
await p.waitForFunction(() => document.getElementById("v").readyState >= 1);
console.log("duration", await p.evaluate(() => document.getElementById("v").duration));
for (const s of secs) {
  await p.evaluate((t) => new Promise((r) => { const v = document.getElementById("v"); v.onseeked = () => r(); v.currentTime = t; }), Number(s));
  await p.waitForTimeout(300);
  await p.locator("#v").screenshot({ path: `${dir}/t${s}.png` });
}
await b.close();
