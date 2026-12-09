// The furnished guest room and its bathroom: pure checks of the plan the 3D model is built from. Nothing overlaps, nothing stands against the window or the
// curtains, the doors and walkways stay clear, and the tour walks only where there is room. No browser.
import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { model as hallSchema } from "../src/lib/model-schema";
import { outerStairSteps, platformOuterRadius, rampLayout } from "../src/lib/hallLayout";
import { hotelTour, layoutHacienda, showcaseRoom } from "../src/lib/hotelLayout";
import { guestRoomPlan, type Piece } from "../src/lib/roomPlan";
import { buildHotel } from "../src/components/viewer/hotelGeometry";

const hall = hallSchema.parse(JSON.parse(readFileSync("content/models/meeting-hall.json", "utf8"))), hd = hall.dims;
const hotel = JSON.parse(readFileSync("content/models/hotel.json", "utf8"));
const fp = { east: platformOuterRadius(hd), west: platformOuterRadius(hd) + outerStairSteps(hd) * hd.outer_stairs_tread_m, northSouth: platformOuterRadius(hd), rampSide: rampLayout(hd).rOut };
const site = hotel.site.options.find((o: { id: string }) => o.id === hotel.site.default_option);
const H = layoutHacienda({ w: site.width_m, d: site.depth_m }, fp, hotel.dims);
const R = showcaseRoom(H), P = guestRoomPlan(R, hotel.dims);
const get = (id: string) => P.pieces.find((p) => p.id === id)!;
const gap1 = (a: [number, number], b: [number, number]) => Math.max(a[0] - b[1], b[0] - a[1]);                        // distance between two intervals (negative if they overlap)
const gap = (a: Piece, b: Piece) => { const gu = gap1(a.u, b.u), gv = gap1(a.v, b.v); return gu > 0 && gv > 0 ? Math.hypot(gu, gv) : Math.max(gu, gv); };
const overlapsHeight = (a: Piece, b: Piece) => a.h[0] < b.h[1] - 1e-9 && b.h[0] < a.h[1] - 1e-9;
const within = (p: Piece, z: { u: [number, number]; v: [number, number] }) => p.u[0] >= z.u[0] - 1e-9 && p.u[1] <= z.u[1] + 1e-9 && p.v[0] >= z.v[0] - 1e-9 && p.v[1] <= z.v[1] + 1e-9;
const bedroom = ["bed", "nightstand-a", "nightstand-b", "bench", "tv-console", "desk", "desk-chair"], hallItems = ["wardrobe"], bathItems = ["tub", "tub-filler", "shower-screen", "toilet", "vanity", "towel-ladder"];

test.describe("the guest room plan", () => {
  test("every piece stands inside its own room: the bedroom, the entrance hall or the bathroom", () => {
    for (const id of bedroom) expect(within(get(id), P.bedroom), id).toBe(true);
    for (const id of hallItems) expect(within(get(id), P.hall), id).toBe(true);
    for (const id of bathItems) expect(within(get(id), P.bath), id).toBe(true);
  });
  test("no two pieces occupy the same space, and the ones that stand next to each other keep a gap of at least 4 cm", () => {
    for (let i = 0; i < P.pieces.length; i++) for (let j = i + 1; j < P.pieces.length; j++) {
      const a = P.pieces[i]!, b = P.pieces[j]!;
      if (!overlapsHeight(a, b)) continue;
      expect(gap(a, b), `${a.id} and ${b.id}`).toBeGreaterThanOrEqual(0.04 - 1e-9);
    }
  });
  test("nothing stands against the window, the curtains or the sill: furniture is at least 30 cm from the window wall", () => {
    for (const id of bedroom) expect(get(id).v[0] - P.back, id).toBeGreaterThanOrEqual(0.3);
    for (const z of P.clear) for (const p of P.pieces) { if (overlapsHeight(z, p)) expect(gap(z, p) >= -1e-9, `${p.id} is inside "${z.id}"`).toBe(true); }
  });
  test("the walk from the door to the bed, and the walk through the bathroom door, are at least 60 cm wide", () => {
    const aisle = (a: string, b: string) => gap(get(a), get(b));
    expect(aisle("wardrobe", "tub"), "from the hall to the tub").toBeGreaterThan(0.6);
    expect(P.hall.u[1] - get("wardrobe").u[1], "hall beside the wardrobe").toBeGreaterThanOrEqual(0.9);
    expect(aisle("shower-screen", "vanity"), "between the screen and the vanity").toBeGreaterThanOrEqual(0.7);
    expect(aisle("vanity", "toilet"), "between the vanity and the toilet").toBeGreaterThanOrEqual(0.2);
    expect(P.bathDoor.v[1] - P.bathDoor.v[0], "the bathroom doorway").toBeGreaterThanOrEqual(0.78);
    expect(aisle("tv-console", "bench"), "between the console and the bench").toBeGreaterThanOrEqual(0.6);
  });
  test("the tour walks only where there is room: every point of the room and bathroom walks is at least 25 cm from every piece", () => {
    const tour = hotelTour(H, hotel.dims);
    for (const id of ["room", "bath"]) {
      const walk = tour.find((t) => t.id === id)!.walk!.filter((q) => q[0] > P.u0 && q[0] < P.u1 && q[2] < P.rd - 0.01 && q[1] < 2);
      expect(walk.length, id).toBeGreaterThan(2);
      for (const [x, , z] of walk) for (const p of P.pieces) expect(gap({ id: "camera", u: [x!, x!], v: [z!, z!], h: [0, 2] }, p), `${id} at ${x!.toFixed(2)},${z!.toFixed(2)} against ${p.id}`).toBeGreaterThanOrEqual(0.25);
    }
  });
});

test.describe("the geometry follows the plan", () => {
  test("the room has its own sliding door and a sliding bathroom door, and the bathroom mirror has a pane for the live reflection", () => {
    const m = buildHotel(H, hotel.dims, 1.2);
    const ids = m.doors.map((d) => d.id);
    expect(ids).toContain("room-door"); expect(ids).toContain("room-bath-door");
    const door = m.doors.find((d) => d.id === "room-door")!, bath = m.doors.find((d) => d.id === "room-bath-door")!;
    expect(door.centre[0], "in the opening of the room's door").toBeGreaterThan(P.door.u[0]); expect(door.centre[0]).toBeLessThan(P.door.u[1]);
    expect(bath.centre[2], "in the opening of the bathroom's door").toBeGreaterThan(P.bathDoor.v[0]); expect(bath.centre[2]).toBeLessThan(P.bathDoor.v[1]);
    expect(m.vanityMirror.u[1] - m.vanityMirror.u[0]).toBeGreaterThan(0.8);
    expect(m.vanityMirror.v, "on the vanity wall of the bathroom").toBeGreaterThan(P.rd - 0.1); expect(m.vanityMirror.v).toBeLessThan(P.rd);
  });
});
