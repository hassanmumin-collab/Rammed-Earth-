import { expect, test } from "@playwright/test";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const STEP_SLUGS = readdirSync("content/guidelines").map((f) => f.replace(/\.mdx?$/, ""));
const STUDIO = ["campus", "record"];
const PAGES = ["/", "/guidelines/", "/guidelines/sources/", "/about/", ...STEP_SLUGS.map((s) => `/guidelines/${s}/`), ...STUDIO.map((s) => `/studio/${s}/`)];

test("there are 14 guideline steps (spec 5.1)", () => {
  expect(STEP_SLUGS).toHaveLength(14);
});

for (const path of PAGES) {
  test(`loads ${path}`, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const res = await page.goto(path);
    expect(res?.status()).toBe(200);
    await expect(page.locator("h1")).toHaveCount(1);
    await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
    expect(errors).toEqual([]);
    // no horizontal scroll on phones or desktop
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });
}

test("guidelines overview lists all 14 steps", async ({ page }) => {
  await page.goto("/guidelines/");
  await expect(page.getByTestId("step-list").locator("li")).toHaveCount(14);
});

test("draft steps show the draft banner", async ({ page }) => {
  await page.goto("/guidelines/setting-up-formwork/");
  await expect(page.getByTestId("draft-banner")).toHaveText("Draft, under technical review");
});

test("structural steps end with the licensed engineer line; others do not", async ({ page }) => {
  await page.goto("/guidelines/bond-beams-and-roof-connection/");
  await expect(page.getByTestId("engineer-line")).toHaveText("Structural design must be done or checked by a licensed engineer.");
  await page.goto("/guidelines/checking-moisture/");
  await expect(page.getByTestId("engineer-line")).toHaveCount(0);
});

// Owner decision 2026-12-09: the 3D Studio is the campus only, and its page shows the 3D and its controls and nothing else.
test("the campus page shows only the 3D and its controls: no description, no labels, no notes, no hotspot list", async ({ page }) => {
  await page.goto("/studio/campus/");
  for (const id of ["concept-label", "security-label", "campus-notes", "campus-status", "hotel-note-list", "hotel-note-panel", "hotel-tour-caption"]) await expect(page.getByTestId(id), id).toHaveCount(0);
  await expect(page.locator("main p, main section p").filter({ hasText: /perimeter wall|rammed earth wall|design choice/i })).toHaveCount(0);
});

test("the old addresses of the hotel, the meeting hall, the perimeter wall and the studio index lead to the campus", async ({ page }) => {
  for (const old of ["/studio/", "/studio/hotel/", "/studio/meeting-hall/", "/studio/perimeter-wall/"]) {
    await page.goto(old);
    await page.waitForURL(/\/studio\/campus\/$/);
  }
});

test("contact shows the email and WhatsApp number, and the menu has the 3D page before the guidelines", async ({ page }) => {
  await page.goto("/about/");
  await expect(page.getByRole("link", { name: "hassan.mumin@berkeley.edu" })).toHaveAttribute("href", "mailto:hassan.mumin@berkeley.edu");
  await expect(page.getByRole("link", { name: "+1 510 541 8404" })).toHaveAttribute("href", "https://wa.me/15105418404");
  const labels = await page.getByRole("navigation", { name: "Main" }).locator("a").allInnerTexts();
  expect(labels).toEqual(["3D Studio", "Guidelines", "About / Contact"]);
});

test("the 3D page is a video with the player's own controls, full screen included", async ({ page }) => {
  await page.goto("/studio/campus/");
  const v = page.getByTestId("campus-video");
  await expect(v).toHaveAttribute("controls", "");
  await expect(v.locator("source")).toHaveAttribute("src", "/media/earthworks-campus-tour-hd.mp4");
});

// Spec 6.5: the site must never call the wall blast-proof / blast-resistant or claim certification.
test("built site never claims blast-proof, blast-resistant or certified", () => {
  const files: string[] = [];
  const walk = (d: string) => readdirSync(d).forEach((n) => { const p = join(d, n); statSync(p).isDirectory() ? walk(p) : p.endsWith(".html") && files.push(p); });
  walk("dist");
  expect(files.length).toBeGreaterThan(20);
  for (const f of files) {
    const text = readFileSync(f, "utf8").replace(/<[^>]+>/g, " ");
    expect(text, f).not.toMatch(/blast[- ]?(proof|resistant)|bomb[- ]?proof/i);
    // "certified" may only appear inside the mandatory label ("has not been designed, tested or certified" / "tested or certified against")
    const stripped = text.replace(/Security concept only\..*?recognised standards\./s, "");
    expect(stripped, f).not.toMatch(/\bcertified\b/i);
  }
});

// Owner decision 2026-12-02: no pictures or videos on the site for now, and no placeholders for them either.
test("no page shows an image, a video, an embedded player or a picture placeholder", async ({ page }) => {
  for (const p of PAGES) {
    await page.goto(p);
    for (const sel of ["img", "video", "iframe", "picture", "svg image"]) expect(await page.locator(sel).count(), `${p}: ${sel}`).toBe(0);
    const body = (await page.locator("body").innerText()).toLowerCase();
    expect(body, p).not.toContain("photo coming from pilot build");
    expect(body, p).not.toContain("play video");
  }
});
