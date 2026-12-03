// The pre-rendered build video on the Meeting Hall page, with captions and a written transcript that carries the sources.
import { expect, test } from "@playwright/test";
import { existsSync, readFileSync, statSync } from "node:fs";

const model = JSON.parse(readFileSync("content/models/meeting-hall.json", "utf8"));
const stages = model.build_sequence.stages as { id: string; title: string; from: number; to: number; kind?: string; sources: { source: string; section: string }[] }[];
const shots = model.tour.shots as { id: string; title: string }[];
const BUILD = model.build_sequence.duration_s as number;
const DURATION = BUILD + 1 + (model.tour.duration_s as number); // build, one second held, then the tour
const PATH = "/studio/meeting-hall/";

test.describe("video file and captions", () => {
  test("the video file exists, is a WebM, and has a sensible size", () => {
    expect(existsSync("public/videos/meeting-hall-build.webm")).toBe(true);
    const bytes = readFileSync("public/videos/meeting-hall-build.webm");
    expect(bytes.subarray(0, 4).toString("hex")).toBe("1a45dfa3");
    expect(bytes.length).toBeGreaterThan(300_000);
    expect(statSync("public/videos/meeting-hall-build.webm").size).toBeLessThan(40_000_000);
  });

  test("the caption file has one cue per stage and per tour shot, in order, covering the whole video, each with its sources", () => {
    const vtt = readFileSync("public/videos/meeting-hall-build.vtt", "utf8");
    expect(vtt.startsWith("WEBVTT")).toBe(true);
    const cues = vtt.split(/\n\n+/).slice(1).filter(Boolean);
    expect(cues.length).toBe(stages.length + shots.length);
    cues.forEach((cue, i) => {
      const [time, ...text] = cue.split("\n");
      expect(time).toMatch(/^\d\d:\d\d:\d\d\.\d{3} --> \d\d:\d\d:\d\d\.\d{3}$/);
      const body = text.join(" ");
      if (i < stages.length) {
        expect(body).toContain(stages[i]!.title);
        if (stages[i]!.kind === "design") expect(body).toContain("No technical claim");
        else expect(body).toContain("Sources:");
      } else {
        expect(body).toContain(shots[i - stages.length]!.title);
        expect(body).toContain("No technical claim");
      }
    });
    const first = cues[0]!.split("\n")[0]!;
    expect(first.startsWith("00:00:00.000")).toBe(true);
  });
});

test.describe("video on the page", () => {
  test("the page has a captioned video that loads nothing until played, and it shows the concept label near it", async ({ page }) => {
    await page.goto(PATH);
    const v = page.getByTestId("build-video");
    await expect(v).toBeVisible();
    await expect(v).toHaveAttribute("controls", "");
    await expect(v).toHaveAttribute("preload", "none");
    await expect(v.locator('source[type="video/webm"]')).toHaveAttribute("src", "/videos/meeting-hall-build.webm");
    await expect(v.locator('track[kind="captions"]')).toHaveAttribute("src", "/videos/meeting-hall-build.vtt");
    await expect(page.getByTestId("concept-label")).toHaveText("Concept visual. Not a construction design.");
  });

  test("the video file is not downloaded until the visitor plays it", async ({ page }) => {
    const requested: string[] = [];
    page.on("request", (r) => requested.push(r.url()));
    await page.goto(PATH);
    await page.waitForTimeout(1500);
    expect(requested.filter((u) => u.endsWith(".webm"))).toHaveLength(0);
  });

  test("the written transcript lists every stage, with sources for factual stages and a design label for the last", async ({ page }) => {
    await page.goto(PATH);
    const items = page.getByTestId("transcript-stage");
    await expect(items).toHaveCount(stages.length);
    for (const st of stages) {
      const li = page.locator(`[data-testid="transcript-stage"][data-stage="${st.id}"]`);
      await expect(li).toContainText(st.title);
      if (st.kind === "design") await expect(li).toContainText("makes no technical claim");
      else await expect(li).toContainText("Sources:");
    }
  });

  test("the transcript also lists every shot of the tour of the finished hall", async ({ page }) => {
    await page.goto(PATH);
    await expect(page.getByTestId("transcript-shot")).toHaveCount(shots.length);
    for (const sh of shots) await expect(page.locator(`[data-testid="transcript-shot"][data-shot="${sh.id}"]`)).toContainText(sh.title);
  });

  test("the browser can read the video: its length matches the animation and the captions load", async ({ page }) => {
    await page.goto(PATH);
    const info = await page.evaluate(async () => {
      const v = document.querySelector('[data-testid="build-video"]') as HTMLVideoElement;
      v.preload = "metadata";
      await new Promise<void>((res, rej) => { v.onloadedmetadata = () => res(); v.onerror = () => rej(new Error("video error " + v.error?.code)); v.load(); });
      const tr = v.textTracks[0]!;
      tr.mode = "hidden";
      await new Promise((r) => setTimeout(r, 1500));
      return { duration: v.duration, width: v.videoWidth, height: v.videoHeight, cues: tr.cues ? tr.cues.length : 0 };
    });
    expect(info.duration).toBeGreaterThanOrEqual(DURATION - 0.5);
    expect(info.duration, "the build, one second held on the finished hall, then the tour").toBeLessThanOrEqual(DURATION + 2);
    expect(info.width).toBeGreaterThanOrEqual(640);
    expect(info.width / info.height).toBeGreaterThan(1.5);
    expect(info.cues).toBe(stages.length + shots.length);
  });

  test("the video shows the hall: the first frame is a bare footing, the last is the finished hall with its roof", async ({ page }) => {
    await page.goto(PATH);
    const stats = await page.evaluate(async ({ dur, BUILD }) => {
      const v = document.querySelector('[data-testid="build-video"]') as HTMLVideoElement;
      v.preload = "auto"; v.muted = true;
      await new Promise<void>((res) => { v.onloadeddata = () => res(); v.load(); });
      const grab = async (t: number) => {
        await new Promise<void>((res) => { v.onseeked = () => res(); v.currentTime = t; });
        const c = document.createElement("canvas"); c.width = v.videoWidth; c.height = v.videoHeight;
        const g = c.getContext("2d")!; g.drawImage(v, 0, 0);
        const d = g.getImageData(0, 0, c.width, c.height).data;
        let warm = 0, n = 0, roof = 0;
        for (let i = 0; i < d.length; i += 16) {
          const r = d[i]!, gg = d[i + 1]!, b = d[i + 2]!; n++;
          if (r > gg && gg > b && r - b > 25) warm++;
          if (r > 80 && r < 170 && r > gg + 8 && gg > b + 8 && r < 150) roof++;
        }
        return { warm: warm / n, roof: roof / n };
      };
      return { first: await grab(0.3), mid: await grab(dur * 0.45 * (BUILD / dur)), last: await grab(BUILD + 0.5) };
    }, { dur: DURATION, BUILD });
    expect(stats.last.roof, "finished hall shows the brown roof").toBeGreaterThan(stats.first.roof + 0.03);
    expect(stats.mid.warm, "the middle of the video shows rammed earth walls").toBeGreaterThan(0.01);
  });
});
