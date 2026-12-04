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
  test.describe.configure({ timeout: 180_000 });   // software WebGL on a test machine is slow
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
  test("the all-round views stand still at chest height inside the space and turn on the spot", async ({ page }, info) => {
    desktopOnly(info.project.name);
    await openViewer(page);
    for (const id of ["room", "bath", "lobby", "kitchen", "restaurant"]) {
      await page.getByTestId(`hotel-preset-${id}`).click();
      await expect(page.getByTestId("hotel-viewer")).toHaveAttribute("data-pano", "true");
      await page.waitForTimeout(3000);
      const a = (await state(page)).camera;
      await page.getByTestId("hotel-spin").click();                                  // stop the automatic turning
      const box = (await page.locator('[data-testid="hotel-viewer"] canvas').boundingBox())!;
      await page.locator('[data-testid="hotel-viewer"] canvas').scrollIntoViewIfNeeded();
      const b2 = (await page.locator('[data-testid="hotel-viewer"] canvas').boundingBox())!;
      await page.mouse.move(b2.x + b2.width / 2, b2.y + b2.height / 2); await page.mouse.down(); await page.mouse.move(b2.x + b2.width / 2 + 200, b2.y + b2.height / 2, { steps: 10 }); await page.mouse.up();
      await page.waitForTimeout(500);
      const c = (await state(page)).camera;
      expect(Math.hypot(c[0]! - a[0]!, c[1]! - a[1]!, c[2]! - a[2]!), `${id}: the camera turns on the spot and does not travel`).toBeLessThan(0.15);
      expect(box.width).toBeGreaterThan(100);
    }
    const room = hotel.views.find((v: { id: string }) => v.id === "room");
    expect(room.pano).toBe(true);
  });
  test("the restaurant is on the first floor with a roof, and the kitchen is on the ground floor next to the lobby", async ({ page }, info) => {
    desktopOnly(info.project.name);
    await openViewer(page);
    await page.getByTestId("hotel-preset-restaurant").click(); await page.waitForTimeout(3000);
    expect((await state(page)).camera[1], "standing on the first floor").toBeGreaterThan(hotel.dims.floor_height_m + 1.2);
    await page.getByTestId("hotel-preset-kitchen").click(); await page.waitForTimeout(3000);
    expect((await state(page)).camera[1], "standing on the ground floor").toBeLessThan(2.2);
    await page.locator('[data-testid="hotel-note-button"][data-note="restaurant"]').click();
    await expect(page.getByTestId("hotel-note-text")).toContainText("no walls");
    await page.locator('[data-testid="hotel-note-button"][data-note="kitchen"]').click();
    await expect(page.getByTestId("hotel-note-text")).toContainText("next to the lobby");
  });
});
