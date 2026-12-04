// Hotel plan layout: pure checks. The capacity study prints how many rooms fit for each site shape, so the numbers can be read in the test output.
import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { model as hallSchema } from "../src/lib/model-schema";
import { outerStairSteps, platformOuterRadius, rampLayout } from "../src/lib/hallLayout";
import { bestLayout, layoutHotel, wingDepth, type HallFootprint, type Rect } from "../src/lib/hotelLayout";

const hall = hallSchema.parse(JSON.parse(readFileSync("content/models/meeting-hall.json", "utf8")));
const hotel = JSON.parse(readFileSync("content/models/hotel.json", "utf8"));
const hd = hall.dims;
const fp: HallFootprint = { east: platformOuterRadius(hd), west: platformOuterRadius(hd) + outerStairSteps(hd) * hd.outer_stairs_tread_m, northSouth: platformOuterRadius(hd), rampSide: rampLayout(hd).rOut };
const area = (r: Rect) => r.w * r.d;
const overlap = (a: Rect, b: Rect) => a.x < b.x + b.w - 1e-9 && b.x < a.x + a.w - 1e-9 && a.z < b.z + b.d - 1e-9 && b.z < a.z + a.d - 1e-9;

test.describe("site", () => {
  test("seven plots of 20 m by 20 m make 2800 m2, and every site option has that area", () => {
    expect(hotel.site.plots * hotel.site.plot_side_m ** 2).toBe(2800);
    for (const o of hotel.site.options) expect(o.width_m * o.depth_m, o.label).toBeGreaterThan(2795);
  });
});

test.describe("hotel layout", () => {
  for (const o of hotel.site.options) {
    const L = bestLayout({ w: o.width_m, d: o.depth_m }, fp, hotel.dims);
    test(`site ${o.label}: if it works, nothing overlaps, everything is inside the site and the hall stays clear; if not, the reason is given`, () => {
      if (!L.ok) { expect(L.reasons.length).toBeGreaterThan(0); return; }
      const rooms = [...L.north, ...L.south, ...L.west];
      for (const r of rooms) { expect(r.x).toBeGreaterThanOrEqual(-1e-9); expect(r.z).toBeGreaterThanOrEqual(-1e-9); expect(r.x + r.w).toBeLessThanOrEqual(o.width_m + 1e-9); expect(r.z + r.d).toBeLessThanOrEqual(o.depth_m + 1e-9); }
      for (let i = 0; i < rooms.length; i++) for (let j = i + 1; j < rooms.length; j++) expect(overlap(rooms[i]!, rooms[j]!), `rooms ${i} and ${j}`).toBe(false);
      for (const r of rooms) { expect(overlap(r, L.courtyard)).toBe(false); expect(overlap(r, L.block)).toBe(false); }
      expect(overlap(L.courtyard, L.block)).toBe(false);
      for (const r of rooms) { const dx = Math.min(Math.max(L.hall.cx, r.x), r.x + r.w) - L.hall.cx, dz = Math.min(Math.max(L.hall.cz, r.z), r.z + r.d) - L.hall.cz; expect(Math.hypot(dx, dz), "room clear of the hall ring").toBeGreaterThan(fp.northSouth); }
      for (const r of [L.block, L.courtyard]) expect(r.x + r.w, "west of the hall's stairs and plaza").toBeLessThanOrEqual(L.hall.cx - L.hall.west - hotel.dims.plaza_m + 1e-9);
    });
  }
  test("the room count equals the rooms placed, and a longer site never holds fewer rooms", () => {
    const a = layoutHotel({ w: 70, d: 40 }, fp, hotel.dims), b = layoutHotel({ w: 80, d: 40 }, fp, hotel.dims);
    expect(a.roomCount).toBe(a.north.length + a.south.length + a.west.length);
    expect(b.roomCount).toBeGreaterThanOrEqual(a.roomCount);
  });
  test("a site too narrow for the hall is reported, not silently accepted", () => {
    expect(layoutHotel({ w: 140, d: 20 }, fp, hotel.dims).ok).toBe(false);
  });
  test("capacity study (printed): rooms that fit around the fixed hall, per site shape", () => {
    const lines = ["", "site                 | normal rooms | compact rooms | courtyard OK", "---------------------|--------------|---------------|-------------"];
    for (const o of hotel.site.options) {
      const n = bestLayout({ w: o.width_m, d: o.depth_m }, fp, hotel.dims), c = bestLayout({ w: o.width_m, d: o.depth_m }, fp, hotel.dims, hotel.dims.compact_room_width_m);
      lines.push(`${o.label.padEnd(20)} | ${String(n.ok ? n.roomCount : "-").padStart(12)} | ${String(c.ok ? c.roomCount : "-").padStart(13)} | ${n.ok} / ${c.ok}   ${n.reasons[0] ?? ""}`);
    }
    lines.push(`hall footprint: east ${fp.east} m, west ${fp.west} m, north/south ${fp.northSouth} m; wing depth ${wingDepth(hotel.dims)} m`);
    console.log(lines.join("\n"));
    expect(lines.length).toBeGreaterThan(4);
  });
});
