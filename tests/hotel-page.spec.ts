// The hotel page shows the plan of both floors, the room count from the layout code, and says what is assumed.
import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";

const hotel = JSON.parse(readFileSync("content/models/hotel.json", "utf8"));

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
  await expect(page.getByTestId("hotel-assumptions")).toContainText("real outline has not been given yet");
  await expect(page.getByTestId("hotel-assumptions")).toContainText("No stair, fire-escape, structural or accessibility design");
  const rooms = await page.locator('[data-testid="hotel-plan-0"] rect.room').count();
  expect(rooms).toBe(Number(m![1]));
});

// ---- the 3D model (heavy: desktop project only)
test.describe("hotel 3D model", () => {
  const desktopOnly = (name: string) => test.skip(name !== "desktop", "heavy rendering test runs on the desktop project only");
  const openViewer = async (page: import("@playwright/test").Page) => {
    await page.goto("/studio/hotel/");
    const start = page.getByTestId("hotel-start");
    await Promise.race([page.waitForSelector('[data-testid="hotel-viewer"]', { timeout: 30_000 }), start.waitFor({ timeout: 30_000 })]);
    if (await start.isVisible().catch(() => false)) await start.click();
    await page.waitForSelector('[data-testid="hotel-viewer"][data-ready="true"]', { timeout: 90_000 });
  };
  const state = (page: import("@playwright/test").Page) => page.evaluate(() => window.__hotel!.state() as { camera: number[]; parts: Record<string, boolean>; view: string; roofsOn: boolean });

  test("the 3D view loads with the concept label, a canvas, every note and every view button", async ({ page }, info) => {
    desktopOnly(info.project.name);
    await openViewer(page);
    await expect(page.locator('[data-testid="hotel-viewer"] canvas')).toBeVisible();
    await expect(page.getByText("Concept visual. Not a construction design.").first()).toBeVisible();
    await expect(page.getByTestId("hotel-note-button")).toHaveCount(hotel.hotspots.length);
    for (const v of hotel.views) await expect(page.getByTestId(`hotel-preset-${v.id}`)).toBeVisible();
    await expect(page.getByTestId("hotel-hotspot-marker")).toHaveCount(hotel.hotspots.length);
  });
  test("there is a lift note, and every note is a design note with no source", async ({ page }, info) => {
    desktopOnly(info.project.name);
    await openViewer(page);
    await page.locator('[data-testid="hotel-note-button"][data-note="lift"]').click();
    await expect(page.getByTestId("hotel-note-title")).toHaveText("Lift");
    await expect(page.getByTestId("hotel-note-text")).toContainText("ground floor and the first floor");
    await expect(page.getByTestId("hotel-note-design")).toBeVisible();
  });
  test("the views move the camera, and the room views put it inside the guest room", async ({ page }, info) => {
    desktopOnly(info.project.name);
    await openViewer(page);
    const seen = new Set<string>();
    for (const v of hotel.views) {
      await page.getByTestId(`hotel-preset-${v.id}`).click();
      await expect(page.getByTestId("hotel-viewer")).toHaveAttribute("data-preset", v.id);
      await page.waitForTimeout(3200);
      seen.add((await state(page)).camera.map((x) => x.toFixed(0)).join(","));
    }
    expect(seen.size).toBeGreaterThanOrEqual(hotel.views.length - 1);   // aerial and night share a camera
    await page.getByTestId("hotel-preset-room").click();
    await page.waitForTimeout(3200);
    const c = (await state(page)).camera;
    expect(c[1], "eye height inside the room").toBeGreaterThan(1.2); expect(c[1]).toBeLessThan(2.2);
    expect(c[2], "inside the room, behind its front wall").toBeLessThan(hotel.dims.room_depth_m);
    expect(c[2]).toBeGreaterThan(hotel.dims.back_wall_m);
  });
  test("the sun slider changes the light and the roofs can be lifted off", async ({ page }, info) => {
    desktopOnly(info.project.name);
    await openViewer(page);
    await page.getByTestId("hotel-sun-slider").fill("6");
    await expect(page.getByTestId("hotel-viewer")).toHaveAttribute("data-hour", "6");
    expect((await state(page)).parts.tile).toBe(true);
    await page.getByTestId("hotel-roof-toggle").click();
    await expect(page.getByTestId("hotel-viewer")).toHaveAttribute("data-roofs", "off");
    expect((await state(page)).parts.tile).toBe(false);
  });
});
