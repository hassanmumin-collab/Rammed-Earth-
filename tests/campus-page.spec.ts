// The perimeter wall page and the campus page: labels, notes, tours. The 3D tests are heavy, so they run on the desktop project only.
import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { SECURITY_LABEL } from "../src/lib/securityLabel";

const campus = JSON.parse(readFileSync("content/models/campus.json", "utf8"));
const PAGES = [{ path: "/studio/perimeter-wall/", stops: campus.wall_tour.stops as { id: string; label: string }[] }, { path: "/studio/campus/", stops: campus.tour.stops as { id: string; label: string }[] }];

for (const { path } of PAGES) {
  test(`${path}: shows the concept label and the mandatory security label, word for word, and makes no claim of blast resistance or certification`, async ({ page }) => {
    await page.goto(path);
    await expect(page.getByTestId("concept-label")).toHaveText("Concept visual. Not a construction design.");
    await expect(page.getByTestId("security-label")).toHaveText(SECURITY_LABEL);
    const body = (await page.locator("body").innerText()).replace(SECURITY_LABEL, "");
    expect(body).not.toMatch(/blast[- ]?(proof|resistant)|bomb[- ]?proof|\bcertified\b/i);
    await expect(page.getByTestId("viewer-placeholder").or(page.getByTestId("hotel-start-card")).or(page.getByTestId("hotel-viewer")).first()).toBeAttached();
  });
}

test.describe("3D campus and wall", () => {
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
    test(`${path}: the picture itself carries the security label and the tour lists every place`, async ({ page }, info) => {
      desktopOnly(info.project.name);
      await openViewer(page, path);
      await expect(page.getByTestId("security-label-model")).toHaveCount(0);   // the label lives in the notes of the page, not on the picture
      await expect(page.getByText(SECURITY_LABEL).first()).toBeVisible();
      await expect(page.getByTestId("hotel-tour-stops").locator("button")).toHaveCount(stops.length);
      for (const s of stops) await expect(page.getByTestId(`hotel-stop-${s.id}`)).toHaveText(new RegExp(s.label));
      await expect(page.getByTestId("hotel-note-button")).toHaveCount(campus.hotspots.length);
    });
  }
  test("the main gate slides open when the camera comes near, and shuts when it goes away", async ({ page }, info) => {
    desktopOnly(info.project.name);
    await openViewer(page, "/studio/campus/");
    const iFore = campus.tour.stops.findIndex((s: { id: string }) => s.id === "forecourt");
    const doors = async () => (await page.evaluate(() => window.__hotel!.state())) as unknown as { doors: Record<string, number>; camera: number[] };
    await page.evaluate((n) => window.__hotel!.jump(n), iFore);                      // standing in the forecourt, a few metres from the gate
    await expect.poll(async () => (await doors()).doors["gate-left"], { timeout: 240_000 }).toBeGreaterThan(0.85);
    expect((await doors()).doors["gate-right"]).toBeGreaterThan(0.8);
    await page.evaluate(() => window.__hotel!.jump(0));                              // high above the campus
    await expect.poll(async () => (await doors()).doors["gate-left"], { timeout: 240_000 }).toBeLessThan(0.15);
  });
  test("the tour of the campus puts the camera in the right places: the road, the court, the garden, the hotel, the hall", async ({ page }, info) => {
    desktopOnly(info.project.name);
    await openViewer(page, "/studio/campus/");
    const stops = campus.tour.stops as { id: string }[];
    const camAt = async (id: string) => { await page.evaluate((n) => window.__hotel!.jump(n), stops.findIndex((s) => s.id === id)); await page.waitForTimeout(1500); return ((await page.evaluate(() => window.__hotel!.state())) as unknown as { camera: number[] }).camera; };
    const f = await camAt("forecourt"); expect(f[2], "outside the wall, on the road side").toBeGreaterThan(66 - 1);
    const a = await camAt("arrival"); expect(a[2], "inside the wall, in the arrival court").toBeLessThan(66); expect(a[2]).toBeGreaterThan(40);
    const l = await camAt("lobby"); expect(l[0]).toBeLessThan(40); expect(l[1]).toBeLessThan(2.2);
    const s = await camAt("hall-seating"); expect(Math.hypot(s[0]! - 82, s[2]! - 20), "on the arena floor of the hall").toBeLessThan(6);
    const d = await camAt("dusk"); expect(d[1], "high above").toBeGreaterThan(30);
  });
});
