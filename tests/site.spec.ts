import { expect, test } from "@playwright/test";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const STEP_SLUGS = readdirSync("content/guidelines").map((f) => f.replace(/\.mdx?$/, ""));
const STUDIO = ["meeting-hall", "hotel", "perimeter-wall", "campus"];
const PAGES = ["/", "/guidelines/", "/guidelines/sources/", "/studio/", "/why-rammed-earth/", "/about/", ...STEP_SLUGS.map((s) => `/guidelines/${s}/`), ...STUDIO.map((s) => `/studio/${s}/`)];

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

for (const s of STUDIO) {
  test(`3D page ${s} shows the concept label`, async ({ page }) => {
    await page.goto(`/studio/${s}/`);
    await expect(page.getByTestId("concept-label")).toHaveText("Concept visual. Not a construction design.");
  });
}

test("perimeter wall page shows the mandatory security label verbatim", async ({ page }) => {
  await page.goto("/studio/perimeter-wall/");
  await expect(page.getByTestId("security-label")).toHaveText(
    "Security concept only. The blast and vehicle-impact performance of this wall has not been designed, tested or certified. Any real perimeter must be designed by a qualified security and blast engineer and tested or certified against recognised standards.",
  );
});

test("contact form is present and disabled until a form service is configured", async ({ page }) => {
  await page.goto("/about/");
  await expect(page.getByTestId("contact-form")).toBeVisible();
  if (!process.env.PUBLIC_FORM_ENDPOINT) await expect(page.getByRole("button", { name: "Send" })).toBeDisabled();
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
    // The one exception is the animation we generate ourselves on the Meeting Hall page (the build and the film of the finished hall). It is not a photo or an embedded player.
    const expectVideos = p.startsWith("/studio/meeting-hall") ? 1 : 0;
    for (const sel of ["img", "video", "iframe", "picture", "svg image"]) expect(await page.locator(sel).count(), `${p}: ${sel}`).toBe(sel === "video" ? expectVideos : 0);
    const body = (await page.locator("body").innerText()).toLowerCase();
    expect(body, p).not.toContain("photo coming from pilot build");
    expect(body, p).not.toContain("play video");
  }
});
