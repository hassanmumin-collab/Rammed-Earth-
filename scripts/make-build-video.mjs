// Renders the build animation of the meeting hall to a WebM video, frame by frame, so the result is smooth even on a slow machine.
// Usage: node scripts/make-build-video.mjs [fps] [port]   (needs `pnpm build` and the site served, e.g. node scripts/serve-dist.mjs 4321)
// The video has two parts: the build animation, then a tour of the finished hall (aerial orbit, the stairs and ramp, the red carpet, inside).
// Writes public/videos/meeting-hall-build.webm and meeting-hall-build.vtt (captions: each stage note with its sources).
import { chromium } from "@playwright/test";
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { parse } from "yaml";

const fps = Number(process.argv[2] ?? 20), port = Number(process.argv[3] ?? 4321);
const model = JSON.parse(readFileSync("content/models/meeting-hall.json", "utf8"));
const duration = model.build_sequence.duration_s, stages = model.build_sequence.stages;
const tour = model.tour, shots = tour.shots;
const HOLD = fps;                                   // one second held on the finished hall
const buildFrames = Math.round(duration * fps), tourFrames = Math.round(tour.duration_s * fps);
const frames = buildFrames + HOLD + tourFrames;
const tourStart = duration + 1;                     // seconds
const pw = join(homedir(), "AppData", "Local", "ms-playwright");
const ffmpegDir = readdirSync(pw).filter((d) => d.startsWith("ffmpeg-")).sort().pop();
const ffmpeg = join(pw, ffmpegDir, "ffmpeg-win64.exe");
if (!existsSync(ffmpeg)) throw new Error("Playwright's ffmpeg was not found at " + ffmpeg);
mkdirSync("public/videos", { recursive: true });
const out = "public/videos/meeting-hall-build.webm";

// ---- captions: each stage note with its sources
const shortName = (id) => { const y = parse(readFileSync(`content/sources/${id}.yaml`, "utf8")); return y.short ?? y.title; };
const ts = (sec) => { const ms = Math.round(sec * 1000), h = Math.floor(ms / 3600000), m = Math.floor((ms % 3600000) / 60000), s = Math.floor((ms % 60000) / 1000); return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}.${String(ms % 1000).padStart(3, "0")}`; };
let vtt = "WEBVTT\n\n";
for (const st of stages) {
  const src = st.kind === "design" ? "Design choice in this illustration. No technical claim." : "Sources: " + st.sources.map((x) => `${shortName(x.source)}, section ${x.section}`).join("; ") + ".";
  vtt += `${ts(st.from * duration)} --> ${ts(st.to * duration - 0.05)}\n${st.title}. ${st.note} ${src}\n\n`;
}
let acc = 0;
for (const sh of shots) {
  const from = tourStart + acc; acc += sh.seconds;
  const src = sh.kind === "design" ? "Design choice in this illustration. No technical claim." : "Sources: " + sh.sources.map((x) => `${shortName(x.source)}, section ${x.section}`).join("; ") + ".";
  vtt += `${ts(from)} --> ${ts(tourStart + acc - 0.05)}
${sh.title}. ${sh.note} ${src}

`;
}
writeFileSync("public/videos/meeting-hall-build.vtt", vtt);

// ---- render
const browser = await chromium.launch({ channel: "chrome", args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
page.on("pageerror", (e) => console.error("pageerror:", e.message));
await page.goto(`http://localhost:${port}/studio/meeting-hall/`);
await page.waitForSelector('[data-testid="viewer"][data-ready="true"]', { timeout: 120000 });
await page.waitForTimeout(4000); // let the full-size wall texture arrive

const enc = spawn(ffmpeg, ["-y", "-hide_banner", "-loglevel", "error", "-f", "image2pipe", "-framerate", String(fps), "-c:v", "mjpeg", "-i", "pipe:0",
  "-vf", "scale=trunc(iw/2)*2:trunc(ih/2)*2", "-c:v", "libvpx", "-b:v", "0", "-crf", "9", "-pix_fmt", "yuv420p", "-auto-alt-ref", "0", "-an", out], { stdio: ["pipe", "inherit", "inherit"] });
const done = new Promise((res, rej) => { enc.on("exit", (c) => (c === 0 ? res() : rej(new Error("ffmpeg exited " + c)))); });

const titles = stages.map((s) => ({ from: s.from, to: s.to, title: s.title }));
let a2 = 0; const tourTitles = shots.map((x) => { const from = a2 / tour.duration_s; a2 += x.seconds; return { from, to: a2 / tour.duration_s, title: x.title }; });
const t0 = Date.now();
for (let i = 0; i < frames; i++) {
  const inTour = i >= buildFrames + HOLD;
  const t = inTour ? Math.min(1, (i - buildFrames - HOLD) / tourFrames) : Math.min(1, i / buildFrames);
  const jpeg = await page.evaluate(async ({ t, titles, mode }) => {
    const png = await window.__viewer.renderFrame(t, mode);
    const img = new Image(); img.src = png; await img.decode();
    const c = document.createElement("canvas"); c.width = img.width; c.height = img.height;
    const g = c.getContext("2d");
    g.drawImage(img, 0, 0);
    const box = (x, y, text, size, bold) => {
      g.font = `${bold ? "700" : "600"} ${size}px Inter, Segoe UI, Arial, sans-serif`;
      const w = g.measureText(text).width, h = size * 1.7;
      g.fillStyle = "rgba(255,255,255,0.88)"; g.fillRect(x, y, w + size, h);
      g.fillStyle = "#2b2623"; g.textBaseline = "middle"; g.fillText(text, x + size / 2, y + h / 2);
    };
    const S = c.height / 549;
    box(10 * S, 10 * S, "Concept visual. Not a construction design.", 14 * S, true);
    const st = titles.find((s) => t >= s.from && t < s.to) ?? titles[titles.length - 1];
    box(10 * S, 46 * S, st.title, 18 * S, true);
    g.fillStyle = "rgba(43,38,35,0.25)"; g.fillRect(0, c.height - 6 * S, c.width, 6 * S);
    g.fillStyle = "#a8472a"; g.fillRect(0, c.height - 6 * S, c.width * t, 6 * S);
    return c.toDataURL("image/jpeg", 0.92).split(",")[1];
  }, { t, titles: inTour ? tourTitles : titles, mode: inTour ? "tour" : "build" });
  if (!enc.stdin.write(Buffer.from(jpeg, "base64"))) await new Promise((r) => enc.stdin.once("drain", r));
  if (i % 40 === 0) console.log(`frame ${i}/${frames}  ${(((Date.now() - t0) / 1000) | 0)} s`);
}
enc.stdin.end();
await done;
await browser.close();
console.log(`wrote ${out} (${frames} frames at ${fps} fps, ${duration} s) in ${(((Date.now() - t0) / 1000) | 0)} s`);
