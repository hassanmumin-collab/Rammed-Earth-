// M2 acceptance for the Meeting Hall viewer: orbit, hotspots, sun slider, cutaway, natural earth colours with visible strata,
// fullscreen, PNG capture, and load time on a 4G connection (spec 6.2, 6.3, 6.6 and milestone M2).
import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";

const model = JSON.parse(readFileSync("content/models/meeting-hall.json", "utf8"));
const PATH = "/studio/meeting-hall/";

// Software WebGL is slow. Give the 3D tests room.
test.setTimeout(90_000);

async function open(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(PATH);
  // Phones show a start card; wide screens start by themselves. Wait for whichever appears first.
  await page.waitForSelector('[data-testid="viewer-start"], [data-testid="viewer"]', { timeout: 60_000 });
  const start = page.getByTestId("viewer-start");
  if (await start.isVisible()) await start.click();
  await page.waitForSelector('[data-testid="viewer"][data-ready="true"]', { timeout: 60_000 });
  return errors;
}
type ViewerState = { camera: number[]; altitude: number; azimuth: number; night: number; cutaway: boolean; seq: { active: boolean; t: number; playing: boolean; wallH: number }; parts: Record<string, boolean>; seats: number; wallClip: number };
const state = (page: Page) => page.evaluate(() => window.__viewer!.state() as unknown as ViewerState);
const setSeq = async (page: Page, t: number) => { await page.evaluate((x) => window.__viewer!.setSeq(x), t); await page.waitForTimeout(350); };
const desktopOnly = (name: string) => test.skip(name !== "desktop", "heavy rendering test runs on the desktop project only");

test.describe("viewer basics", () => {
  test("loads, renders a WebGL canvas and shows the concept label", async ({ page }) => {
    const errors = await open(page);
    await expect(page.locator('[data-testid="viewer"] canvas')).toBeVisible();
    await expect(page.getByTestId("concept-label")).toHaveText("Concept visual. Not a construction design.");
    await expect(page.getByTestId("no-webgl")).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test("the model page states that all dimensions are illustrative", async ({ page }) => {
    await open(page);
    await expect(page.getByTestId("model-status")).toContainText("illustrative concept values");
    await expect(page.getByTestId("model-status")).toContainText("not engineering values");
    await expect(page.getByTestId("palette-status")).toContainText("photograph");
  });

  test("orbit: dragging the canvas moves the camera", async ({ page }, info) => {
    desktopOnly(info.project.name);
    await open(page);
    await page.waitForTimeout(3500);
    const before = (await state(page)).camera;
    await page.locator('[data-testid="viewer"] canvas').scrollIntoViewIfNeeded();   // the video and its transcript sit above the viewer
    const box = (await page.locator('[data-testid="viewer"] canvas').boundingBox())!;
    await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.6);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.7, box.y + box.height * 0.55, { steps: 12 });
    await page.mouse.up();
    await page.waitForTimeout(500);
    const after = (await state(page)).camera;
    expect(Math.hypot(...before.map((v, i) => v - after[i]!))).toBeGreaterThan(0.5);
  });

  test("zoom: the mouse wheel changes the camera distance", async ({ page }, info) => {
    desktopOnly(info.project.name);
    await open(page);
    await page.waitForTimeout(3500);
    const dist = async () => { const c = (await state(page)).camera; return Math.hypot(c[0]!, c[1]!, c[2]!); };
    const before = await dist();
    await page.locator('[data-testid="viewer"] canvas').scrollIntoViewIfNeeded();   // the video and its transcript sit above the viewer
    const box = (await page.locator('[data-testid="viewer"] canvas').boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.wheel(0, -600);
    await page.waitForTimeout(600);
    expect(await dist()).toBeLessThan(before - 1);
  });
});

test.describe("camera presets", () => {
  test("aerial, entrance, interior and night each move the camera, and the courtyard view is explained as unavailable", async ({ page }) => {
    await open(page);
    const seen = new Set<string>();
    for (const p of model.presets) {
      await page.getByTestId(`preset-${p.id}`).click();
      await expect(page.getByTestId("viewer")).toHaveAttribute("data-preset", p.id);
      await page.waitForTimeout(3200);
      const c = (await state(page)).camera;
      seen.add(c.map((v) => v.toFixed(0)).join(","));
      expect(Math.hypot(c[0]! - p.position[0], c[1]! - p.position[1], c[2]! - p.position[2]), `camera reached ${p.id}`).toBeLessThan(2.5);
    }
    expect(seen.size).toBe(model.presets.length);
    const courtyard = page.getByTestId("preset-courtyard");
    await expect(courtyard).toBeDisabled();
    await expect(page.getByText("The hall has no courtyard")).toBeVisible();
  });

  test("the night view puts the sun below the horizon and lights the building", async ({ page }) => {
    await open(page);
    await page.getByTestId("preset-night").click();
    await page.waitForTimeout(500);
    const s = await state(page);
    expect(s.altitude).toBeLessThan(-10);
    expect(s.night).toBeGreaterThan(0.9);
  });
});

test.describe("sun slider", () => {
  test("moving the slider changes the sun height and direction: east in the morning, west in the afternoon", async ({ page }) => {
    await open(page);
    const slider = page.getByTestId("sun-slider");
    const set = async (h: string) => { await slider.fill(h); await page.waitForTimeout(150); return state(page); };
    const am = await set("8"), noon = await set("12"), pm = await set("16");
    expect(am.altitude).toBeGreaterThan(25); expect(am.altitude).toBeLessThan(35);
    expect(noon.altitude).toBeGreaterThan(85);
    expect(Math.abs(am.altitude - pm.altitude)).toBeLessThan(0.1);
    expect(am.azimuth).toBeGreaterThan(60); expect(am.azimuth).toBeLessThan(120);
    expect(pm.azimuth).toBeGreaterThan(240); expect(pm.azimuth).toBeLessThan(300);
    await expect(page.getByTestId("sun-time")).toHaveText("16:00");
    await expect(page.getByTestId("sun-readout")).toContainText("degrees");
  });

  test("the page names its sun position source and says the times are solar time", async ({ page }) => {
    await open(page);
    await expect(page.getByText("Mogadishu position")).toBeVisible();
    await expect(page.getByText("solar time, not clock time")).toBeVisible();
  });
});

test.describe("hotspots", () => {
  test("every hotspot has a marker and a list entry, and opens a short note: factual notes with sources, design notes labelled as design choices", async ({ page }) => {
    await open(page);
    await expect(page.getByTestId("hotspot-marker")).toHaveCount(model.hotspots.length);
    await expect(page.getByTestId("note-button")).toHaveCount(model.hotspots.length);
    for (const h of model.hotspots) {
      await page.locator(`[data-testid="note-button"][data-note="${h.id}"]`).click();
      await expect(page.getByTestId("note-title")).toHaveText(h.title);
      const text = (await page.getByTestId("note-text").innerText()).trim();
      expect(text.length, h.id).toBeGreaterThan(40);
      expect(text.split(/\s+/).length, `${h.id} is a short note`).toBeLessThanOrEqual(80);
      if (h.kind === "design") {
        await expect(page.getByTestId("note-design"), h.id).toBeVisible();
        await expect(page.getByTestId("note-sources"), h.id).toHaveCount(0);
      } else {
        expect(await page.getByTestId("note-sources").locator("li").count(), h.id).toBeGreaterThanOrEqual(1);
      }
    }
  });

  test("the round hall, tiered seating, ceiling and finishes are described, and the finishes are design notes", async ({ page }) => {
    await open(page);
    for (const id of ["round-wall", "tiered-seating", "ceiling", "lighting", "stage-wall"]) await expect(page.locator(`[data-testid="note-button"][data-note="${id}"]`)).toHaveCount(1);
    await page.locator('[data-testid="note-button"][data-note="round-wall"]').click();
    await expect(page.getByTestId("note-text")).toContainText("circular moulds");
    await page.locator('[data-testid="note-button"][data-note="ceiling"]').click();
    await expect(page.getByTestId("note-text")).toContainText("not the roof frame");
  });

  test("the wall-height note says the model is higher than the NMAC table and is flagged to check", async ({ page }) => {
    await open(page);
    await page.locator('[data-testid="note-button"][data-note="wall-height"]').click();
    await expect(page.getByTestId("note-text")).toContainText("144 inches");
    await expect(page.getByTestId("note-check")).toBeVisible();
  });

  test("clicking a marker in the scene opens its note", async ({ page }, info) => {
    desktopOnly(info.project.name);
    await open(page);
    await page.getByTestId("preset-entrance").click();
    await page.waitForTimeout(3500);
    const marker = page.locator('[data-testid="hotspot-marker"]:visible').first();
    await expect(marker).toBeVisible();
    await marker.click({ force: true });
    await expect(page.getByTestId("note-title")).not.toHaveCount(0);
  });
});

test.describe("cutaway", () => {
  test("shows a wall section with its layers, each with a sourced note, and closes again", async ({ page }) => {
    await open(page);
    const toggle = page.getByTestId("cutaway-toggle");
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByTestId("viewer")).toHaveAttribute("data-cutaway", "true");
    await expect(page.getByTestId("note-button")).toHaveCount(model.cutaway.layers.length);
    await expect(page.getByTestId("layer-marker")).toHaveCount(model.cutaway.layers.length);
    for (const l of model.cutaway.layers) {
      await page.locator(`[data-testid="note-button"][data-note="${l.id}"]`).click();
      await expect(page.getByTestId("note-title")).toHaveText(l.title);
      expect(await page.getByTestId("note-sources").locator("li").count(), l.id).toBeGreaterThanOrEqual(1);
    }
    await toggle.click();
    await expect(page.getByTestId("viewer")).toHaveAttribute("data-cutaway", "false");
    await expect(page.getByTestId("note-button")).toHaveCount(model.hotspots.length);
  });

  test("the layers include the footing, stem wall, rammed lifts and bond beam", () => {
    const ids = model.cutaway.layers.map((l: { id: string }) => l.id);
    for (const id of ["footing", "stem-wall", "lifts", "bond-beam"]) expect(ids).toContain(id);
  });

  test("the cutaway camera view comes close to the wall section", async ({ page }, info) => {
    desktopOnly(info.project.name);
    await open(page);
    await page.getByTestId("cutaway-toggle").click();
    await page.waitForTimeout(3500);
    const c = (await state(page)).camera;
    expect(Math.hypot(c[0]!, c[2]!)).toBeLessThan(14);
  });
});

test.describe("fullscreen and screenshot", () => {
  test("Save a PNG downloads a real PNG image", async ({ page }, info) => {
    desktopOnly(info.project.name);
    await open(page);
    await page.waitForTimeout(3000);
    const [download] = await Promise.all([page.waitForEvent("download"), page.getByTestId("screenshot").click()]);
    expect(download.suggestedFilename()).toMatch(/^earthworks-meeting-hall-.*\.png$/);
    const path = await download.path();
    const bytes = readFileSync(path!);
    expect(bytes.length).toBeGreaterThan(5_000);
    expect(bytes.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
  });

  test("a full-screen button is present and works without errors", async ({ page }, info) => {
    desktopOnly(info.project.name);
    const errors = await open(page);
    const btn = page.getByTestId("fullscreen");
    await expect(btn).toHaveText("Full screen");
    await btn.click();
    await page.waitForTimeout(500);
    expect(errors).toEqual([]);
  });
});

test.describe("natural earth colour with visible strata, checked from rendered pixels (spec 6.6)", () => {
  // Average colour of two patches of the round wall either side of the entrance, from the real rendered frame.
  async function wallColour(page: Page) {
    return page.evaluate(async () => {
      const url = window.__viewer!.snapshot();
      const img = new Image();
      img.src = url;
      await img.decode();
      const c = document.createElement("canvas");
      c.width = img.width; c.height = img.height;
      const ctx = c.getContext("2d")!;
      ctx.drawImage(img, 0, 0);
      const patches = [[0.31, 0.48, 0.37, 0.58], [0.62, 0.48, 0.72, 0.60]];
      let r = 0, g = 0, b = 0, n = 0;
      const rows: number[] = [];
      for (const [x0, y0, x1, y1] of patches) {
        const d = ctx.getImageData(Math.floor(x0! * c.width), Math.floor(y0! * c.height), Math.floor((x1! - x0!) * c.width), Math.floor((y1! - y0!) * c.height));
        for (let y = 0; y < d.height; y++) {
          let rowL = 0;
          for (let x = 0; x < d.width; x++) { const i = (y * d.width + x) * 4; r += d.data[i]!; g += d.data[i + 1]!; b += d.data[i + 2]!; n++; rowL += 0.3 * d.data[i]! + 0.59 * d.data[i + 1]! + 0.11 * d.data[i + 2]!; }
          rows.push(rowL / d.width);
        }
      }
      const mean = rows.reduce((a, v) => a + v, 0) / rows.length;
      const sd = Math.sqrt(rows.reduce((a, v) => a + (v - mean) ** 2, 0) / rows.length);
      return { r: r / n, g: g / n, b: b / n, rowStd: sd, rowMean: mean };
    });
  }

  for (const [label, hour] of [["morning", 8], ["midday", 12], ["late afternoon", 16.5]] as const) {
    test(`the wall is warm earth, not white or grey, with horizontal banding, in the ${label}`, async ({ page }, info) => {
      desktopOnly(info.project.name);
      await open(page);
      await page.getByTestId("preset-entrance").click();
      await page.evaluate((h) => window.__viewer!.setHour(h), hour);
      await page.waitForTimeout(3800);
      const c = await wallColour(page);
      // warm: red above green above blue
      expect(c.r, `${label} r>g`).toBeGreaterThan(c.g);
      expect(c.g, `${label} g>b`).toBeGreaterThan(c.b);
      expect(c.r - c.b, `${label} warmth`).toBeGreaterThan(25);
      // not white, not near black
      const lum = 0.3 * c.r + 0.59 * c.g + 0.11 * c.b;
      expect(lum, `${label} not white`).toBeLessThan(225);
      expect(lum, `${label} not black`).toBeGreaterThan(55);
      // visible strata: brightness varies from row to row (bands), not a flat fill
      expect(c.rowStd, `${label} banding`).toBeGreaterThan(3);
    });
  }

  test("the wall tone changes with the sun: late afternoon light on the west wall is brighter than morning shade", async ({ page }, info) => {
    desktopOnly(info.project.name);
    await open(page);
    await page.getByTestId("preset-entrance").click();
    await page.evaluate(() => window.__viewer!.setHour(8));
    await page.waitForTimeout(3800);
    const am = await wallColour(page);
    await page.evaluate(() => window.__viewer!.setHour(16.5));
    await page.waitForTimeout(600);
    const pm = await wallColour(page);
    expect(pm.rowMean).toBeGreaterThan(am.rowMean * 1.05);
  });
});

test.describe("start card on phones (the 3D engine loads only when asked)", () => {
  test.use({ viewport: { width: 412, height: 915 }, isMobile: true, hasTouch: true });
  test("a phone sees the start card, and no 3D code is downloaded until it is tapped", async ({ page }) => {
    const requested: string[] = [];
    page.on("request", (r) => requested.push(r.url()));
    await page.goto(PATH);
    await expect(page.getByTestId("viewer-start-card")).toBeVisible();
    await expect(page.getByTestId("viewer-start")).toBeVisible();
    await page.waitForTimeout(1500);
    expect(requested.filter((u) => /\/Viewer\./.test(u)), "no viewer chunk before the tap").toHaveLength(0);
    await expect(page.locator("canvas")).toHaveCount(0);
    await page.getByTestId("viewer-start").tap();
    await page.waitForSelector('[data-testid="viewer"][data-ready="true"]', { timeout: 60_000 });
    expect(requested.filter((u) => /\/Viewer\./.test(u)).length, "viewer chunk after the tap").toBeGreaterThanOrEqual(1);
    await expect(page.getByTestId("viewer-start-card")).toHaveCount(0);
  });
});

test.describe("round hall: seating, ceiling and finishes are built and shown", () => {
  test("the finished hall shows the roof, the slat ceiling under it, the stage, every tier and all the seats", async ({ page }) => {
    await open(page);
    const s = await state(page);
    for (const part of ["earth", "roof", "ceilingBack", "ceilingSlats", "ceilingRings", "plasterSkin", "slats", "stage", "floor", "inlay", "podium", "platformTrim", "platformInlay", "stairsOut", "ramp", "rails", "carpet", "stageWall", "stageSteps", "stageRamp", "toiletWalls", "toiletRoof", "toiletDoors", "toiletSigns", "stepLights", "oculus", "cove", "bulbs", "brassRing"]) expect(s.parts[part], part).toBe(true);
    for (let k = 0; k < model.dims.seat_rows; k++) expect(s.parts[`tier${k}`], `tier ${k}`).toBe(true);
    expect(s.seats).toBeGreaterThanOrEqual(280);
    expect(s.seats).toBeLessThanOrEqual(330);
    expect(s.seq.active).toBe(false);
  });
  test("the interior view looks at the stage across the floor and shows a ceiling, not a roof frame", async ({ page }) => {
    await open(page);
    await page.getByTestId("preset-ceiling").click();
    await expect(page.getByTestId("viewer")).toHaveAttribute("data-preset", "ceiling");
    const s = await state(page);
    expect(s.parts.ceilingBack && s.parts.ceilingSlats).toBe(true);
    expect(s.parts.rafters, "rafters sit above the ceiling, behind its backing").toBe(true);
  });
});

test.describe("build animation (engineering animation)", () => {
  test("the panel has play, finish, speed and a progress slider, and starts as the finished hall", async ({ page }) => {
    await open(page);
    await expect(page.getByTestId("seq-play")).toBeVisible();
    await expect(page.getByTestId("seq-finish")).toBeDisabled();
    await expect(page.getByTestId("seq-speed")).toBeVisible();
    await expect(page.getByTestId("seq-slider")).toBeVisible();
    await expect(page.getByTestId("seq-record")).toHaveCount(0);   // no video: the animation is only shown in 3D
    await expect(page.getByTestId("viewer")).toHaveAttribute("data-seq-active", "false");
  });

  test("every stage, in order, shows its title and a note: factual stages carry sources, the interior stage is a design note", async ({ page }) => {
    await open(page);
    for (const st of model.build_sequence.stages) {
      await setSeq(page, (st.from + st.to) / 2);
      await expect(page.getByTestId("viewer")).toHaveAttribute("data-seq-stage", st.id);
      const note = page.getByTestId("seq-note");
      await expect(note.getByTestId("seq-stage-title")).toHaveText(st.title);
      await expect(page.getByTestId("seq-caption")).toHaveText(st.title);
      if (st.kind === "design") await expect(note.getByTestId("note-design")).toBeVisible();
      else expect(await note.getByTestId("note-sources").locator("li").count(), st.id).toBeGreaterThanOrEqual(1);
    }
  });

  test("the wall rises lift by lift: nothing above the plinth at first, then higher, then the full height", async ({ page }) => {
    await open(page);
    const stages = Object.fromEntries(model.build_sequence.stages.map((s: { id: string; from: number; to: number }) => [s.id, s]));
    const lifts = stages.lifts;
    const heights: number[] = [];
    for (const f of [0.05, 0.3, 0.5, 0.8, 1]) { await setSeq(page, lifts.from + f * (lifts.to - lifts.from)); heights.push((await state(page)).seq.wallH); }
    expect(heights[0]).toBeLessThanOrEqual(model.dims.plinth_height_m + 0.151);
    for (let i = 1; i < heights.length; i++) expect(heights[i]!).toBeGreaterThan(heights[i - 1]!);
    expect(heights[heights.length - 1]).toBeCloseTo(model.dims.wall_height_m, 6);
    // each height is the plinth plus a whole number of 0.15 m lifts, except the last one
    for (const h of heights.slice(0, -1)) { const n = (h - model.dims.plinth_height_m) / 0.15; expect(Math.abs(n - Math.round(n))).toBeLessThan(1e-6); }
  });

  test("parts appear in the order of building: footing, wall, openings, bond beam, rafters, roof, then the interior", async ({ page }) => {
    await open(page);
    const at = async (id: string, f: number) => { const st = model.build_sequence.stages.find((x: { id: string }) => x.id === id); await setSeq(page, st.from + f * (st.to - st.from)); return (await state(page)).parts; };
    let p = await at("foundation", 0.8);
    expect(p.plinth && p.footing).toBe(true); expect(p.earth).toBe(false); expect(p.roof).toBe(false); expect(p.ceilingSlats).toBe(false);
    p = await at("forms", 0.5);
    expect(p.formwork, "curved forms are shown while they are in use").toBe(true); expect(p.earth).toBe(false);
    p = await at("lifts", 0.5);
    expect(p.earth && p.formwork).toBe(true); expect(p.glass).toBe(false); expect(p.bondBeam).toBe(false);
    p = await at("openings", 0.7);
    expect(p.glass && p.frames).toBe(true); expect(p.bondBeam).toBe(false); expect(p.formwork).toBe(false);
    p = await at("bond-beam", 0.7);
    expect(p.bondBeam).toBe(true); expect(p.rafters).toBe(false);
    p = await at("roof-frame", 0.6);
    expect(p.rafters && p.compression).toBe(true); expect(p.roof).toBe(false);
    p = await at("roof-cover", 0.9);
    expect(p.roof && p.fascia).toBe(true); expect(p.tier0).toBe(false);
    p = await at("approach", 0.2);
    expect(p.stairsOut && p.ramp && p.rails, "the outside stairs and ramp are built after the roof").toBe(true); expect(p.carpet, "the red carpet is laid last").toBe(false);
    p = await at("approach", 0.9);
    expect(p.carpet).toBe(true);
    const s = await (async () => { const st = model.build_sequence.stages.find((x: { id: string }) => x.id === "interior"); await setSeq(page, st.from + 0.22 * (st.to - st.from)); return state(page); })();
    expect(s.parts.roof, "the roof is lifted away so the interior can be seen").toBe(false);
    expect(s.parts.tier0 && s.parts.stage && s.parts.floor).toBe(true);
    expect(s.seats).toBeGreaterThan(0);
    expect(s.seats).toBeLessThan(280);
  });

  test("the seating goes in row by row, lowest row first, and the ceiling and lights come last", async ({ page }) => {
    await open(page);
    const st = model.build_sequence.stages.find((x: { id: string }) => x.id === "interior");
    const counts: number[] = [];
    for (const u of [0.1, 0.3, 0.5]) { await setSeq(page, st.from + u * (st.to - st.from)); counts.push((await state(page)).seats); }
    for (let i = 1; i < counts.length; i++) expect(counts[i]!).toBeGreaterThanOrEqual(counts[i - 1]!);
    await setSeq(page, st.from + 0.3 * (st.to - st.from));
    expect((await state(page)).parts.ceilingSlats).toBe(false);
    await setSeq(page, st.from + 0.95 * (st.to - st.from));
    const p = (await state(page)).parts;
    expect(p.ceilingSlats && p.bulbs && p.oculus).toBe(true);
  });

  test("Play runs the animation, Pause stops it, and Show the finished hall goes back", async ({ page }) => {
    await open(page);
    await page.evaluate(() => window.__viewer!.setSpeed(12));
    await page.getByTestId("seq-play").click();
    await expect(page.getByTestId("viewer")).toHaveAttribute("data-seq-active", "true");
    await page.waitForTimeout(800);
    const mid = await state(page);
    expect(mid.seq.t).toBeGreaterThan(0.02);
    await page.getByTestId("seq-pause").click();
    const t1 = (await state(page)).seq.t;
    await page.waitForTimeout(600);
    expect((await state(page)).seq.t).toBeCloseTo(t1, 3);
    await page.getByTestId("seq-play").click();
    await page.waitForFunction(() => { const s = window.__viewer!.state() as unknown as { seq: { t: number; playing: boolean } }; return s.seq.t >= 1 && !s.seq.playing; }, undefined, { timeout: 40_000 });
    await page.getByTestId("seq-finish").click();
    await expect(page.getByTestId("viewer")).toHaveAttribute("data-seq-active", "false");
    expect((await state(page)).parts.roof).toBe(true);
  });

  test("the slider drives the animation", async ({ page }) => {
    await open(page);
    await page.getByTestId("seq-slider").fill("430");
    await expect(page.getByTestId("viewer")).toHaveAttribute("data-seq-active", "true");
    expect((await state(page)).seq.t).toBeCloseTo(0.43, 2);
    await expect(page.getByTestId("viewer")).toHaveAttribute("data-seq-stage", "lifts");
  });

  test("hotspot markers are hidden while the animation is shown, because most parts are not built yet", async ({ page }) => {
    await open(page);
    await setSeq(page, 0.3);
    for (const m of await page.getByTestId("hotspot-marker").all()) await expect(m).toBeHidden();
    await page.getByTestId("seq-finish").click();
    await page.waitForTimeout(300);
  });

});

test.describe("tour of the finished hall", () => {
  test.describe.configure({ timeout: 180_000 });
  const stops = model.tour.stops as { id: string; label: string; caption: string }[];
  const tstate = (page: Page) => page.evaluate(() => window.__viewer!.state() as unknown as { camera: number[]; tour: { stop: number; phase: string; playing: boolean; fov: number } });
  test("one tour with a play button and a list of every place replaces the old video and shots", async ({ page }) => {
    await open(page);
    await expect(page.getByTestId("tour-play")).toBeVisible();
    await expect(page.getByTestId("tour-stops").locator("button")).toHaveCount(stops.length);
    for (const s of stops) await expect(page.getByTestId(`tour-stop-${s.id}`)).toHaveText(new RegExp(s.label));
    await expect(page.getByTestId("seq-record")).toHaveCount(0);
    await expect(page.locator("video")).toHaveCount(0);
  });
  test("each place puts the camera in the right space: round the outside, up the stairs, in the seating, on the stage", async ({ page }, info) => {
    desktopOnly(info.project.name);
    await open(page);
    const d = model.dims;
    const where: Record<string, (c: number[], f: number) => void> = {
      outside: (c) => { expect(Math.hypot(c[0]!, c[2]!), "outside the hall").toBeGreaterThan(30); },
      approach: (c, f) => { expect(c[0], "inside the entrance, at the top of the seating").toBeGreaterThan(-d.internal_radius_m); expect(c[0]).toBeLessThan(-d.internal_radius_m + 4); expect(c[1], "chest height on the concourse").toBeGreaterThan(d.platform_height_m + 1.3); expect(f).toBeGreaterThanOrEqual(80); },
      seating: (c) => { expect(Math.hypot(c[0]!, c[2]!), "on the arena floor in front of the first row").toBeLessThan(d.arena_radius_m); expect(c[1]).toBeLessThan(2.4); },
      stage: (c) => { expect(c[0], "on the stage").toBeGreaterThan(d.stage_inner_radius_m); expect(c[1]).toBeGreaterThan(d.stage_height_m + 1.3); },
      ceiling: (c) => { expect(c[0]).toBeGreaterThan(d.stage_inner_radius_m); },
      wide: (c) => { expect(c[1], "high up near the stage wall").toBeGreaterThan(d.platform_height_m + 2); expect(c[0]).toBeGreaterThan(8); },
      dusk: (c) => { expect(Math.hypot(c[0]!, c[2]!)).toBeGreaterThan(30); },
    };
    for (let i = 0; i < stops.length; i++) {
      await page.evaluate((n) => window.__viewer!.jump(n), i); await page.waitForTimeout(1500);
      const s = await tstate(page);
      expect(s.tour.stop).toBe(i);
      await expect(page.getByTestId("tour-title")).toHaveText(stops[i]!.label);
      await expect(page.getByTestId("viewer")).toHaveAttribute("data-tour-stop", stops[i]!.id);
      where[stops[i]!.id]!(s.camera, s.tour.fov);
    }
  });
  test("playing the tour runs the first place, can be paused, and moves on to the next place", async ({ page }, info) => {
    desktopOnly(info.project.name);
    await open(page);
    await page.getByTestId("tour-play").click();
    await expect(page.getByTestId("viewer")).toHaveAttribute("data-tour-playing", "true");
    await expect(page.getByTestId("viewer")).toHaveAttribute("data-tour-stop", stops[0]!.id);
    await page.waitForTimeout(2500);
    const a = (await tstate(page)).camera;
    await page.getByTestId("tour-pause").click();
    await expect(page.getByTestId("viewer")).toHaveAttribute("data-tour-playing", "false");
    await page.getByTestId("tour-next").click();
    await expect(page.getByTestId("viewer")).toHaveAttribute("data-tour-stop", stops[1]!.id);
    await page.waitForTimeout(3000);
    const b = (await tstate(page)).camera;
    expect(Math.hypot(b[0]! - a[0]!, b[2]! - a[2]!), "the camera moved on to the approach").toBeGreaterThan(3);
    await page.getByTestId("tour-prev").click();
    await expect(page.getByTestId("viewer")).toHaveAttribute("data-tour-stop", stops[0]!.id);
  });
  test("the tour captions are design notes with no source, and the concept label stays on screen", async ({ page }) => {
    await open(page);
    await page.getByTestId("tour-stop-stage").click();
    await expect(page.getByTestId("tour-note")).toContainText("Design choice");
    await expect(page.getByText("Concept visual. Not a construction design.").first()).toBeVisible();
  });
});
