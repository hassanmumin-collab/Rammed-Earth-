// M2: "loads under 5 seconds on 4G". Runs in its own project, after every other test, so nothing else is loading the machine.
import { expect, test } from "@playwright/test";
import { readdirSync, readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";

const PATH = "/studio/campus/";
test.setTimeout(90_000);

test.describe("load time on a 4G connection (milestone M2: under 5 s)", () => {
  test("the viewer is ready within 5 seconds with 4G-class network and a 4x slower CPU", async ({ browser }, info) => {
    
    const context = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2.6, isMobile: true, hasTouch: true });
    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    await cdp.send("Network.enable");
    await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
    // Same figures as Lighthouse's mobile profile: 1.6 Mbit/s down, 750 kbit/s up, 150 ms round trip.
    await cdp.send("Network.emulateNetworkConditions", { offline: false, downloadThroughput: (1.6 * 1024 * 1024) / 8, uploadThroughput: (750 * 1024) / 8, latency: 150 });
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    const t0 = Date.now();
    await page.goto(PATH, { waitUntil: "commit" });
    // This is a phone-sized screen, so the viewer starts when the visitor taps the start card. The tap is included in the time.
    await page.getByTestId("hotel-start").click();
    await page.waitForSelector('[data-testid="hotel-viewer"][data-ready="true"]', { timeout: 120_000 });
    const ms = Date.now() - t0;
    console.log(`viewer ready after ${ms} ms (4G-class network, CPU 4x slower, software WebGL)`);
    info.annotations.push({ type: "load-ms", description: String(ms) });
    expect(ms).toBeLessThan(5000);
    await context.close();
  });

  test("the 3D code is split from the rest of the site, and stays under a size budget", () => {
    const files = readdirSync("dist/_astro").filter((f) => f.endsWith(".js"));
    const big = files.filter((f) => f.startsWith("HotelViewer."));
    expect(big.length).toBe(1);
    const gz = gzipSync(readFileSync(`dist/_astro/${big[0]}`)).length;
    expect(gz).toBeLessThan(400_000); // budget for 3D code, gzipped
    // other pages do not load the viewer
    expect(readFileSync("dist/guidelines/index.html", "utf8")).not.toContain("Viewer.");
    expect(readFileSync("dist/index.html", "utf8")).not.toContain("Viewer.");
  });

  test("the textures stay under the 2048 px limit", () => {
    const src = readFileSync("src/components/viewer/earthData.ts", "utf8");
    const m = src.match(/TEXTURE_SIZES = \{ draft: (\d+), full: (\d+) \}/);
    expect(m, "TEXTURE_SIZES found").not.toBeNull();
    expect(Number(m![1])).toBeLessThanOrEqual(2048);
    expect(Number(m![2])).toBeLessThanOrEqual(2048);
    expect(Number(m![1])).toBeLessThan(Number(m![2])); // the first frame uses the smaller set
  });
});
