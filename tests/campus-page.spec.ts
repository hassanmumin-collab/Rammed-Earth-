// The campus page: the tour, the doors and the camera. The 3D tests are heavy, so they run on the desktop project only.
import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";

const campus = JSON.parse(readFileSync("content/models/campus.json", "utf8"));
const PAGES = [{ path: "/studio/campus/", stops: campus.tour.stops as { id: string; label: string }[] }];

test.describe("3D campus", () => {
  test.describe.configure({ timeout: 360_000 });
  const desktopOnly = (name: string) => test.skip(name !== "desktop", "heavy rendering test runs on the desktop project only");
  const openViewer = async (page: Page, path: string) => {
    await page.goto(path);
    const start = page.getByTestId("hotel-start");
    await Promise.race([page.waitForSelector('[data-testid="hotel-viewer"]', { timeout: 60_000 }), start.waitFor({ timeout: 60_000 })]);
    if (await start.isVisible().catch(() => false)) await start.click();
    await page.waitForSelector('[data-testid="hotel-viewer"][data-ready="true"]', { timeout: 300_000 });
  };
  for (const { path, stops } of PAGES) {
    test(`${path}: the tour lists every place`, async ({ page }, info) => {
      desktopOnly(info.project.name);
      await openViewer(page, path);
      await expect(page.getByTestId("hotel-tour-stops").locator("button")).toHaveCount(stops.length);
      for (const s of stops) await expect(page.getByTestId(`hotel-stop-${s.id}`)).toHaveText(new RegExp(s.label));
      await expect(page.getByTestId("hotel-note-button")).toHaveCount(0);   // the page shows no notes
    });
  }
  test("the main gate slides open when the camera comes near, and shuts when it goes away", async ({ page }, info) => {
    desktopOnly(info.project.name);
    await openViewer(page, "/studio/campus/");
    const iFore = campus.tour.stops.findIndex((s: { id: string }) => s.id === "gate");
    const doors = async () => (await page.evaluate(() => window.__hotel!.state())) as unknown as { doors: Record<string, number>; camera: number[] };
    await page.evaluate((n) => window.__hotel!.jump(n), iFore);                      // standing a few metres outside the gate
    await expect.poll(async () => (await doors()).doors["gate-left"], { timeout: 240_000 }).toBeGreaterThan(0.85);
    expect((await doors()).doors["gate-right"]).toBeGreaterThan(0.8);
    await page.evaluate(() => window.__hotel!.jump(0));                              // high above the campus
    await expect.poll(async () => (await doors()).doors["gate-left"], { timeout: 240_000 }).toBeLessThan(0.15);
  });
  test("the tour of the campus puts the camera in the right places: the road, the court, the garden, the hotel, the hall", async ({ page }, info) => {
    desktopOnly(info.project.name);
    await openViewer(page, "/studio/campus/");
    const stops = campus.tour.stops as { id: string }[];
    // software 3D is slow: after the jump, wait until the camera has moved and then stopped, not for a fixed time
    const cam = async () => ((await page.evaluate(() => window.__hotel!.state())) as unknown as { camera: number[] }).camera;
    const camAt = async (id: string) => {
      const before = await cam();
      await page.evaluate((n) => window.__hotel!.jump(n), stops.findIndex((s) => s.id === id));
      let last = before, still = 0;
      await expect.poll(async () => { const c = await cam(); const moved = Math.hypot(c[0]! - before[0]!, c[1]! - before[1]!, c[2]! - before[2]!) > 0.05, same = Math.hypot(c[0]! - last[0]!, c[1]! - last[1]!, c[2]! - last[2]!) < 1e-6; still = moved && same ? still + 1 : 0; last = c; return still >= 3; }, { timeout: 180_000, intervals: [400] }).toBe(true);
      return last;
    };
    const f = await camAt("gate"); expect(f[2], "standing just inside the gate, at the end of the short walk through it").toBeGreaterThan(62); expect(f[2]).toBeLessThan(66);
    const a = await camAt("arrival"); expect(a[2], "inside the wall, in the arrival court").toBeLessThan(66); expect(a[2]).toBeGreaterThan(40);
    const l = await camAt("lobby"); expect(l[0]).toBeLessThan(40); expect(l[1]).toBeLessThan(2.2);
    const s = await camAt("hall-seating"); expect(Math.hypot(s[0]! - 82, s[2]! - 20), "on the arena floor of the hall").toBeLessThan(6);
    const d = await camAt("dusk"); expect(d[1], "high above").toBeGreaterThan(30);
  });
});
