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
