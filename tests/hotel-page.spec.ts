// The hotel page: plan of both floors, room count, assumptions, and the 3D model with its one sequenced tour of the whole hotel.
import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { model as hallSchema } from "../src/lib/model-schema";
import { outerStairSteps, platformOuterRadius, rampLayout } from "../src/lib/hallLayout";
import { hotelTour, layoutHacienda, showcaseRoom } from "../src/lib/hotelLayout";

const hotel = JSON.parse(readFileSync("content/models/hotel.json", "utf8"));
const hall = hallSchema.parse(JSON.parse(readFileSync("content/models/meeting-hall.json", "utf8")));
const hd = hall.dims;
const fp = { east: platformOuterRadius(hd), west: platformOuterRadius(hd) + outerStairSteps(hd) * hd.outer_stairs_tread_m, northSouth: platformOuterRadius(hd), rampSide: rampLayout(hd).rOut };
const site = hotel.site.options.find((o: { id: string }) => o.id === hotel.site.default_option);
const H = layoutHacienda({ w: site.width_m, d: site.depth_m }, fp, hotel.dims);
const stops = hotel.tour.stops as { id: string; label: string; caption: string }[];
const fh = hotel.dims.floor_height_m, rd = hotel.dims.room_depth_m, back = hotel.dims.back_wall_m;
const R = showcaseRoom(H);
const inside = (c: number[], r: { x: number; z: number; w: number; d: number }) => c[0]! > r.x && c[0]! < r.x + r.w && c[2]! > r.z && c[2]! < r.z + r.d;

test("the hotel page shows the plan of both floors, the room count and the assumptions, with the concept label", async ({ page }) => {
  await page.goto("/studio/hotel/");
  await expect(page.getByText("Concept visual. Not a construction design.").first()).toBeVisible();
  await expect(page.getByTestId("hotel-plan-0")).toBeVisible();
  await expect(page.getByTestId("hotel-plan-1")).toBeVisible();
  const summary = (await page.getByTestId("hotel-summary").innerText());
  const m = summary.match(/(\d+) rooms on each floor, (\d+) rooms in all/);
  expect(m, summary).not.toBeNull();
  expect(Number(m![1])).toBeGreaterThanOrEqual(17);
  expect(Number(m![2])).toBe(Number(m![1]) * hotel.dims.floors);
  expect(summary).toContain("10 plots");
  await expect(page.getByTestId("hotel-assumptions")).toContainText("real outline has not been given yet");
  await expect(page.getByTestId("hotel-assumptions")).toContainText("No stair, fire-escape, structural or accessibility design");
  expect(await page.locator('[data-testid="hotel-plan-0"] rect.room').count()).toBe(Number(m![1]));
});

// ---- the 3D model (heavy: desktop project only)
test.describe("hotel 3D model", () => {
  test.describe.configure({ timeout: 180_000 });   // software WebGL on a test machine is slow
  const desktopOnly = (name: string) => test.skip(name !== "desktop", "heavy rendering test runs on the desktop project only");
  const openViewer = async (page: Page) => {
    await page.goto("/studio/hotel/");
    const start = page.getByTestId("hotel-start");
    await Promise.race([page.waitForSelector('[data-testid="hotel-viewer"]', { timeout: 30_000 }), start.waitFor({ timeout: 30_000 })]);
    if (await start.isVisible().catch(() => false)) await start.click();
    await page.waitForSelector('[data-testid="hotel-viewer"][data-ready="true"]', { timeout: 90_000 });
  };
  const state = (page: Page) => page.evaluate(() => window.__hotel!.state() as { camera: number[]; parts: Record<string, boolean>; roofsOn: boolean; stop: number; phase: string; playing: boolean; fov: number });
  const jump = async (page: Page, i: number) => { await page.evaluate((n) => window.__hotel!.jump(n), i); await page.waitForTimeout(1200); };

  test("one tour of the whole hotel replaces the separate views: a play button, a list of every place, and every note", async ({ page }, info) => {
    desktopOnly(info.project.name);
    await openViewer(page);
    await expect(page.locator('[data-testid="hotel-viewer"] canvas')).toBeVisible();
    await expect(page.getByText("Concept visual. Not a construction design.").first()).toBeVisible();
    await expect(page.getByTestId("hotel-tour-play")).toBeVisible();
    await expect(page.getByTestId("hotel-tour-stops").locator("button")).toHaveCount(stops.length);
    for (const s of stops) await expect(page.getByTestId(`hotel-stop-${s.id}`)).toHaveText(new RegExp(s.label));
    await expect(page.getByTestId("hotel-note-button")).toHaveCount(hotel.hotspots.length);
    await expect(page.getByTestId("hotel-hotspot-marker")).toHaveCount(hotel.hotspots.length);
    for (const old of ["aerial", "courtyard", "balcony", "entrance"]) await expect(page.getByTestId(`hotel-preset-${old}`)).toHaveCount(0);
  });
  test("there is a lift note, and every note is a design note with no source", async ({ page }, info) => {
    desktopOnly(info.project.name);
    await openViewer(page);
    await page.locator('[data-testid="hotel-note-button"][data-note="lift"]').click();
    await expect(page.getByTestId("hotel-note-title")).toHaveText("Lift");
    await expect(page.getByTestId("hotel-note-text")).toContainText("ground floor and the first floor");
    await expect(page.getByTestId("hotel-note-design")).toBeVisible();
  });
  test("each place of the tour puts the camera in the right space, at chest height, with a wide view inside", async ({ page }, info) => {
    desktopOnly(info.project.name);
    await openViewer(page);
    const where: Record<string, (c: number[], fov: number) => void> = {
      site: (c) => { expect(c[1], "high above the site").toBeGreaterThan(20); },
      garden: (c) => { expect(c[0]).toBeGreaterThan(H.garden.x); expect(c[0]).toBeLessThan(H.garden.x + H.garden.w + 1); expect(Math.abs(c[2]! - H.hall.cz)).toBeLessThan(0.5); expect(c[1]).toBeLessThan(2); },
      lobby: (c, f) => { expect(inside(c, H.lobby), "inside the lobby").toBe(true); expect(f, "a wide view so it does not feel zoomed in").toBeGreaterThanOrEqual(80); },
      kitchen: (c) => { expect(inside(c, H.kitchen), "inside the kitchen").toBe(true); },
      court: (c) => { expect(inside(c, H.courtyard), "in the courtyard").toBe(true); },
      balcony: (c) => { expect(c[1], "on the first floor").toBeGreaterThan(fh + 1.2); expect(c[2]).toBeLessThan(H.wingDepth); },
      restaurant: (c) => { expect(inside(c, H.restaurant), "on the restaurant terrace").toBe(true); expect(c[1]).toBeGreaterThan(fh + 1.2); },
      room: (c, f) => { expect(inside(c, { x: R.x, z: back, w: R.w, d: rd - back }), "inside the guest room").toBe(true); expect(c[2], "well in from the door").toBeLessThan(rd - 1.5); expect(c[1]).toBeGreaterThan(1.3); expect(c[1]).toBeLessThan(1.8); expect(f).toBeGreaterThanOrEqual(80); },
      bath: (c) => { expect(inside(c, { x: R.x + 1.75, z: 3.9, w: R.w - 1.9, d: rd - 3.9 }), "inside the bathroom").toBe(true); },
      dusk: (c) => { expect(c[1], "high above the site").toBeGreaterThan(15); },
    };
    for (let i = 0; i < stops.length; i++) {
      await jump(page, i);
      const s = await state(page);
      expect(s.stop).toBe(i);
      await expect(page.getByTestId("hotel-tour-title")).toHaveText(stops[i]!.label);
      await expect(page.getByTestId("hotel-viewer")).toHaveAttribute("data-tour-stop", stops[i]!.id);
      where[stops[i]!.id]!(s.camera, s.fov);
    }
  });
  test("playing the tour runs the first place, can be paused, and moves on to the next place", async ({ page }, info) => {
    desktopOnly(info.project.name);
    await openViewer(page);
    await page.getByTestId("hotel-tour-play").click();
    await expect(page.getByTestId("hotel-viewer")).toHaveAttribute("data-tour-playing", "true");
    await expect(page.getByTestId("hotel-viewer")).toHaveAttribute("data-tour-stop", stops[0]!.id);
    await page.waitForTimeout(2500);
    const a = (await state(page)).camera;
    await page.getByTestId("hotel-tour-pause").click();
    await expect(page.getByTestId("hotel-viewer")).toHaveAttribute("data-tour-playing", "false");
    await page.getByTestId("hotel-tour-next").click();
    await expect(page.getByTestId("hotel-viewer")).toHaveAttribute("data-tour-stop", stops[1]!.id);
    await page.waitForTimeout(3000);
    const b = (await state(page)).camera;
    expect(Math.hypot(b[0]! - a[0]!, b[2]! - a[2]!), "the camera moved on to the garden").toBeGreaterThan(5);
    expect(b[1], "walking at chest height").toBeLessThan(2.2);
    await page.getByTestId("hotel-tour-prev").click();
    await expect(page.getByTestId("hotel-viewer")).toHaveAttribute("data-tour-stop", stops[0]!.id);
  });
  test("walking into the guest room: the camera starts outside the door, and the window is visible from inside (sky and trees, not a blank panel)", async ({ page }, info) => {
    desktopOnly(info.project.name);
    await openViewer(page);
    const iRoom = stops.findIndex((s) => s.id === "room");
    await page.evaluate((n) => window.__hotel!.goto(n), iRoom);
    await page.waitForTimeout(600);
    expect((await state(page)).camera[2], "starts out on the gallery, outside the door").toBeGreaterThan(rd);
    await jump(page, iRoom);                                                                   // now standing inside, looking towards the window
    const px = await page.evaluate(async () => {
      const png = window.__hotel!.snapshot();
      const img = new Image(); img.src = png; await img.decode();
      const c = document.createElement("canvas"); c.width = img.width; c.height = img.height;
      const g = c.getContext("2d")!; g.drawImage(img, 0, 0);
      const d = g.getImageData(0, 0, c.width, c.height).data;
      let sky = 0, green = 0, n = 0;
      for (let i = 0; i < d.length; i += 16) { const r = d[i]!, gg = d[i + 1]!, b = d[i + 2]!; n++; if (b > r + 25 && b > 150) sky++; if (gg > r + 12 && gg > b + 12) green++; }
      return { sky: sky / n, green: green / n };
    });
    expect(px.sky + px.green, "the window shows the outdoors").toBeGreaterThan(0.02);
  });
  test("the sun slider changes the light and the roofs can be lifted off", async ({ page }, info) => {
    desktopOnly(info.project.name);
    await openViewer(page);
    await page.getByTestId("hotel-sun-slider").fill("6");
    await expect(page.getByTestId("hotel-viewer")).toHaveAttribute("data-hour", "6.00");
    expect((await state(page)).parts.tile).toBe(true);
    await page.getByTestId("hotel-roof-toggle").click();
    await expect(page.getByTestId("hotel-viewer")).toHaveAttribute("data-roofs", "off");
    expect((await state(page)).parts.tile).toBe(false);
  });
  test("the garden between the hotel and the hall is described, and the bathroom ventilation has a note", async ({ page }, info) => {
    desktopOnly(info.project.name);
    await openViewer(page);
    await page.locator('[data-testid="hotel-note-button"][data-note="garden"]').click();
    await expect(page.getByTestId("hotel-note-text")).toContainText("reflecting pools");
    await page.locator('[data-testid="hotel-note-button"][data-note="ventilation"]').click();
    await expect(page.getByTestId("hotel-note-text")).toContainText("shaft");
    await expect(page.getByTestId("hotel-note-text")).toContainText("no window");
  });
  test("the lobby doors slide open when the camera comes near and close again when it leaves", async ({ page }, info) => {
    desktopOnly(info.project.name);
    await openViewer(page);
    const iLobby = stops.findIndex((s) => s.id === "lobby"), iKitchen = stops.findIndex((s) => s.id === "kitchen");
    const doors = async () => (await page.evaluate(() => window.__hotel!.state())) as unknown as { doors: Record<string, number> };
    await page.evaluate((n) => window.__hotel!.at(n, 0.2, "move"), iLobby);       // standing just outside the entrance, on the way in
    await expect.poll(async () => (await doors()).doors["entrance-left"], { timeout: 90_000, message: "left panel slides open" }).toBeGreaterThan(0.85);
    await expect.poll(async () => (await doors()).doors["entrance-right"], { timeout: 30_000, message: "right panel slides open" }).toBeGreaterThan(0.85);
    await page.evaluate((n) => window.__hotel!.at(n, 0.9, "move"), iKitchen);      // far inside the kitchen
    await expect.poll(async () => { const d = (await doors()).doors; return Math.max(d["entrance-left"]!, d["entrance-right"]!, d["courtyard"]!); }, { timeout: 90_000, message: "all doors slide shut" }).toBeLessThan(0.15);
  });
  test("the tour data is consistent: the restaurant is roofed and on the first floor, and each walked stop starts where the last ended unless it fades", async () => {
    const tour = hotelTour(H, hotel.dims);
    expect(tour.map((t) => t.id)).toEqual(stops.map((s) => s.id));
    for (let i = 1; i < tour.length; i++) {
      const cur = tour[i]!, prev = tour[i - 1]!;
      if (!cur.cut && cur.walk && prev.walk) expect(Math.hypot(cur.walk[0]![0] - prev.walk[prev.walk.length - 1]![0], cur.walk[0]![2] - prev.walk[prev.walk.length - 1]![2]), `${cur.id} starts where ${prev.id} ended`).toBeLessThan(0.6);
      for (const p of cur.walk ?? []) { expect(p[0]).toBeGreaterThan(-1); expect(p[0]).toBeLessThan(site.width_m + 1); expect(p[2]).toBeGreaterThan(-1); expect(p[2]).toBeLessThan(site.depth_m + 1); }
    }
    const rest = tour.find((t) => t.id === "restaurant")!;
    expect(rest.walk![rest.walk!.length - 1]![1]).toBeGreaterThan(fh + 1.3);
  });
});
