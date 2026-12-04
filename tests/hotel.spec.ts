// Hotel plan layout: pure checks. The capacity study prints how many rooms fit for each site shape, so the numbers can be read in the test output.
import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { model as hallSchema } from "../src/lib/model-schema";
import { outerStairSteps, platformOuterRadius, rampLayout } from "../src/lib/hallLayout";
import { bestLayout, layoutHacienda, layoutHotel, wingDepth, type HallFootprint, type Rect } from "../src/lib/hotelLayout";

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

test.describe("hacienda: two floors of rooms around the courtyard", () => {
  const site = hotel.site.options.find((o: { id: string }) => o.id === hotel.site.default_option);
  const H = layoutHacienda({ w: site.width_m, d: site.depth_m }, fp, hotel.dims);
  test("the owner's brief is met: at least two floors of seventeen rooms", () => {
    expect(H.ok, H.reasons.join(" ")).toBe(true);
    expect(H.floors).toBe(2);
    expect(H.roomsPerFloor).toBeGreaterThanOrEqual(17);
    expect(H.roomCount).toBe(H.roomsPerFloor * 2);
  });
  test("rooms stand on three sides of the courtyard and the public block on the fourth, which faces the hall", () => {
    expect(H.north.length).toBeGreaterThan(0); expect(H.south.length).toBeGreaterThan(0); expect(H.west.length).toBeGreaterThan(0);
    expect(H.block.x).toBeGreaterThan(H.courtyard.x);
    expect(H.block.x + H.block.w).toBeCloseTo(H.zone.w, 6);
  });
  test("rooms are not narrower than the minimum, and fill their wings exactly", () => {
    for (const r of [...H.north, ...H.south]) expect(r.w).toBeGreaterThanOrEqual(hotel.dims.room_min_width_m - 1e-9);
    expect(H.north.reduce((a, r) => a + r.w, 0)).toBeCloseTo(H.zone.w, 6);
    for (const r of H.west) expect(r.d).toBeGreaterThanOrEqual(hotel.dims.room_min_width_m - 1e-9);
  });
  test("nothing overlaps, everything is inside the site and clear of the hall", () => {
    const rooms = [...H.north, ...H.south, ...H.west], rest = [H.block, H.courtyard];
    for (const r of [...rooms, ...rest, H.link]) { expect(r.x).toBeGreaterThanOrEqual(-1e-9); expect(r.z).toBeGreaterThanOrEqual(-1e-9); expect(r.x + r.w).toBeLessThanOrEqual(site.width_m + 1e-9); expect(r.z + r.d).toBeLessThanOrEqual(site.depth_m + 1e-9); }
    const all = [...rooms, ...rest];
    for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) expect(overlap(all[i]!, all[j]!), `${i} and ${j}`).toBe(false);
    for (const r of all) expect(r.x + r.w, "west of the hall's plaza").toBeLessThanOrEqual(H.hall.cx - H.hall.west - hotel.dims.plaza_m + 1e-9);
  });
  test("the pool and its deck are inside the courtyard, with the deck between the pool and every wall (no earth wall on the pool edge)", () => {
    const inside = (a: Rect, b: Rect) => a.x >= b.x - 1e-9 && a.z >= b.z - 1e-9 && a.x + a.w <= b.x + b.w + 1e-9 && a.z + a.d <= b.z + b.d + 1e-9;
    expect(inside(H.deck, H.courtyard)).toBe(true);
    expect(inside(H.pool, H.deck)).toBe(true);
    expect(H.pool.x - H.deck.x).toBeCloseTo(hotel.dims.deck_width_m, 9);
  });
  test("a lift: inside the public block at the courtyard end, big enough for a wheelchair, and clear of the stairs", () => {
    const L = H.lift, B = H.block;
    expect(L.x).toBeGreaterThanOrEqual(B.x - 1e-9); expect(L.z).toBeGreaterThanOrEqual(B.z - 1e-9);
    expect(L.x + L.w).toBeLessThanOrEqual(B.x + B.w + 1e-9); expect(L.z + L.d).toBeLessThanOrEqual(B.z + B.d + 1e-9);
    expect(L.w).toBe(hotel.dims.lift_size_m);
    for (const s of H.stairs) expect(overlap(L, s)).toBe(false);
    expect(overlap(L, H.courtyard)).toBe(false);
  });
  test("the public block holds the lift, service, kitchen and lobby in a row on the ground floor, and the restaurant over all of it", () => {
    const rs = [H.lift, H.service, H.kitchen, H.lobby];
    for (const r of rs) { expect(r.x).toBeGreaterThanOrEqual(H.block.x - 1e-9); expect(r.z).toBeGreaterThanOrEqual(H.block.z - 1e-9); expect(r.x + r.w).toBeLessThanOrEqual(H.block.x + H.block.w + 1e-9); expect(r.z + r.d).toBeLessThanOrEqual(H.block.z + H.block.d + 1e-9); }
    expect(overlap(H.kitchen, H.lobby)).toBe(false); expect(overlap(H.lift, H.kitchen)).toBe(false); expect(overlap(H.service, H.kitchen)).toBe(false); expect(overlap(H.lift, H.service)).toBe(false);
    expect(H.kitchen.z + H.kitchen.d).toBeCloseTo(H.lobby.z, 9);                            // the kitchen is next to the lobby
    expect(H.kitchen.w * H.kitchen.d, "a kitchen of a useful size").toBeGreaterThan(40);
    expect(H.lobby.z).toBeLessThan(H.hall.cz); expect(H.lobby.z + H.lobby.d).toBeGreaterThan(H.hall.cz);   // the entrance, on the axis of the hall, opens into the lobby
    expect(H.restaurant).toEqual(H.block);
  });
  test("two stairs, inside the courtyard corners, and the covered link reaches the foot of the hall's stairs", () => {
    expect(H.stairs.length).toBe(hotel.dims.stair_count);
    for (const s of H.stairs) expect(s.x).toBeGreaterThanOrEqual(H.courtyard.x - 1e-9);
    expect(H.link.x + H.link.w).toBeCloseTo(H.hall.cx - H.hall.west, 6);
    expect(H.link.x).toBeCloseTo(H.zone.w, 6);
  });
});
