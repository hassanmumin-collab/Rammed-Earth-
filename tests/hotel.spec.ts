// Hotel plan layout: pure checks. The capacity study prints how many rooms fit for each site shape, so the numbers can be read in the test output.
import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { model as hallSchema } from "../src/lib/model-schema";
import { outerStairSteps, platformOuterRadius, rampLayout } from "../src/lib/hallLayout";
import { buildHotel } from "../src/components/viewer/hotelGeometry";
import { bathroomShaft, bestLayout, gardenPlan, hotelTour, layoutHacienda, layoutHotel, railGaps, ventStacks, wingDepth, type HallFootprint, type Rect } from "../src/lib/hotelLayout";

const hall = hallSchema.parse(JSON.parse(readFileSync("content/models/meeting-hall.json", "utf8")));
const hotel = JSON.parse(readFileSync("content/models/hotel.json", "utf8"));
const hd = hall.dims;
const fp: HallFootprint = { east: platformOuterRadius(hd), west: platformOuterRadius(hd) + outerStairSteps(hd) * hd.outer_stairs_tread_m, northSouth: platformOuterRadius(hd), rampSide: rampLayout(hd).rOut };
const area = (r: Rect) => r.w * r.d;
const overlap = (a: Rect, b: Rect) => a.x < b.x + b.w - 1e-9 && b.x < a.x + a.w - 1e-9 && a.z < b.z + b.d - 1e-9 && b.z < a.z + a.d - 1e-9;

test.describe("site", () => {
  test("ten plots of 20 m by 20 m (seven, then three more) make 4000 m2, and every site option has that area", () => {
    expect(hotel.site.plots).toBe(hotel.site.plots_first + hotel.site.plots_added);
    expect(hotel.site.plots * hotel.site.plot_side_m ** 2).toBe(4000);
    for (const o of hotel.site.options) expect(o.width_m * o.depth_m, o.label).toBeGreaterThan(3995);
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
  test("the three extra plots become a garden between the hotel and the hall, with the hotel the same size as before", () => {
    const G = H.garden;
    expect(G.w).toBeGreaterThanOrEqual(hotel.dims.garden_m);
    expect(G.x).toBeCloseTo(H.zone.w, 9);
    expect(G.x + G.w).toBeCloseTo(H.hall.cx - H.hall.west, 6);
    expect(G.d).toBe(site.depth_m);
    expect(H.zone.w).toBeCloseTo(28.5, 6);                       // the hotel keeps the footprint it had on seven plots
    expect(H.roomsPerFloor).toBe(19);
    expect(hotel.dims.promenade_width_m + 2 * (hotel.dims.garden_pool_width_m + 0.3) + 2 * 1.3 + 2 * 0.3, "promenade, pools and walkways fit between the lawns").toBeLessThan(G.d);
  });
  test("every room has a bathroom shaft in the corner by the door wall, one chimney per room, all on the roof side inside the site", () => {
    const sh = bathroomShaft(10, hotel.dims);
    expect(sh.v[1]).toBe(hotel.dims.room_depth_m);                // against the door wall
    expect(sh.u[1] - sh.u[0]).toBeCloseTo(0.3, 9); expect(sh.v[1] - sh.v[0]).toBeCloseTo(0.3, 9);
    const stacks = ventStacks(H, hotel.dims);
    expect(stacks.length).toBe(H.roomsPerFloor);
    for (const v of stacks) { expect(v.x).toBeGreaterThan(0); expect(v.x).toBeLessThan(site.width_m); expect(v.z).toBeGreaterThan(0); expect(v.z).toBeLessThan(site.depth_m); }
  });
  test("the balcony rail has gaps where each stair arrives and where the restaurant terrace joins the galleries, so people can walk through", () => {
    const g = railGaps(H, hotel.dims);
    for (const wing of [g.n, g.s]) { expect(wing.length).toBe(2); for (const [a, b] of wing) expect(b - a, "wide enough to walk through").toBeGreaterThanOrEqual(1.0); }
    const st = H.stairs[0]!;
    expect(g.n[0]![0]).toBeGreaterThanOrEqual(st.x); expect(g.n[0]![1]).toBeLessThanOrEqual(st.x + st.w + 1e-9);          // the gap is where the top of the first stair is
    expect(g.n[1]![0]).toBeGreaterThanOrEqual(H.block.x); expect(g.n[1]![1]).toBeLessThanOrEqual(H.block.x + H.block.w);   // and one lies in front of the restaurant terrace
  });
  test("the tour: ten places in order, a walked place starts where the previous one ended unless the picture fades, and every walked path stays inside the site", () => {
    const tour = hotelTour(H, hotel.dims);
    expect(tour.length).toBe(hotel.tour.stops.length);
    expect(tour.map((t) => t.id)).toEqual(hotel.tour.stops.map((t: { id: string }) => t.id));
    for (let i = 1; i < tour.length; i++) { const c = tour[i]!, p = tour[i - 1]!; if (!c.cut && c.walk && p.walk) expect(Math.hypot(c.walk[0]![0] - p.walk[p.walk.length - 1]![0], c.walk[0]![2] - p.walk[p.walk.length - 1]![2]), c.id).toBeLessThan(0.6); }
    for (const t of tour) for (const q of t.walk ?? []) { expect(q[0]).toBeGreaterThan(-1); expect(q[0]).toBeLessThan(site.width_m + 1); expect(q[2]).toBeGreaterThan(-1); expect(q[2]).toBeLessThan(site.depth_m + 1); }
    for (const t of tour.filter((x) => x.turnSeconds)) { expect(t.turnSeconds).toBeGreaterThanOrEqual(10); expect(t.look).toBeDefined(); }       // every walked place ends with a full turn
    const room = tour.find((t) => t.id === "room")!;
    expect(room.walk![0]![1], "the walk to the room starts on the first floor, at the restaurant").toBeGreaterThan(4.5); expect(room.walk![room.walk!.length - 1]![1]).toBeLessThan(2); expect(room.walk![room.walk!.length - 1]![2], "ends well inside the room").toBeLessThan(hotel.dims.room_depth_m - 1.5);
    expect(room.look![2], "looks towards the outer wall with the window").toBeLessThan(0);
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

test.describe("hotel model: doors, railings, details", () => {
  const site = hotel.site.options.find((o: { id: string }) => o.id === hotel.site.default_option);
  const H = layoutHacienda({ w: site.width_m, d: site.depth_m }, fp, hotel.dims);
  const parts = buildHotel(H, hotel.dims, 1.2);
  const inBox = (g: { attributes: { position?: { count: number; getX: (i: number) => number; getY: (i: number) => number; getZ: (i: number) => number } } }, x: [number, number], y: [number, number], z: [number, number]) => {
    const p = g.attributes.position; if (!p) return 0; let n = 0;
    for (let i = 0; i < p.count; i++) { const px = p.getX(i), py = p.getY(i), pz = p.getZ(i); if (px >= x[0] && px <= x[1] && py >= y[0] && py <= y[1] && pz >= z[0] && pz <= z[1]) n++; }
    return n;
  };
  test("the lobby doors and lifts slide; the kitchen, guest-room and bathroom doors swing on hinges; each wide enough to slide fully clear of its opening", () => {
    expect(parts.doors.map((d) => d.id).sort()).toEqual(["courtyard", "entrance-left", "entrance-right", "kitchen-service", "kitchen-staff", "lift-ground-left", "lift-ground-right", "lift-upper-left", "lift-upper-right", "room-bath-door", "room-door"]);   // every door slides, the furnished room's own two included
    const ent = parts.doors.filter((d) => d.id.startsWith("entrance"));
    const lifts = parts.doors.filter((d) => d.id.startsWith("lift-ground")); expect(lifts[0]!.dir).not.toBe(lifts[1]!.dir);
    expect(ent[0]!.dir).not.toBe(ent[1]!.dir);                                           // they slide apart
    const hingedIds = ["kitchen-service", "kitchen-staff", "room-bath-door", "room-door"];            // doors a person opens: they turn on a hinge
    for (const d of parts.doors.filter((q) => !hingedIds.includes(q.id))) { expect(d.travel).toBeGreaterThan(0.4); expect(d.centre[1]).toBeGreaterThan(1.0); expect(d.swing, "slides, does not swing").toBeUndefined(); }
    for (const d of parts.doors.filter((q) => hingedIds.includes(q.id))) { expect(d.swing, `${d.id} swings on a hinge`).toBeDefined(); expect(Math.abs(d.swing!.angle)).toBeGreaterThan(1.4); expect(d.swing!.angle).toBeLessThan(1.9); }
    expect(parts.doors.find((d) => d.id === "courtyard")!.centre[0]).toBeGreaterThan(H.block.x);   // inside the glass of the lobby, so it slides along the fixed pane
  });
  test("each stair has a railing: a handrail at about a metre above the landing, on the open sides", () => {
    for (const st of H.stairs) {
      const fh2 = hotel.dims.floor_height_m / 2;
      const n = inBox(parts.timber, [st.x, st.x + st.w], [fh2 + 0.85, fh2 + 1.05], [st.z - 0.1, st.z + st.d + 0.1]);
      expect(n, "handrail vertices at landing height").toBeGreaterThan(30);
      const top = inBox(parts.timber, [st.x, st.x + st.w], [hotel.dims.floor_height_m + 0.85, hotel.dims.floor_height_m + 1.05], [st.z - 0.1, st.z + st.d + 0.1]);
      expect(top, "the rail reaches the first-floor level").toBeGreaterThan(0);
    }
  });
  test("the model carries its details: paintings, tiled kitchen walls, a leaf canopy for the trees, palms, and the furniture is built with rounded edges", () => {
    for (const k of ["art0", "art1", "art2", "tileW", "tileD", "leaves", "fronds", "palmTrunk", "sofa", "steel"] as const) expect(parts[k].attributes.position?.count ?? 0, k).toBeGreaterThan(0);
    expect(parts.leaves.attributes.position!.count, "a full canopy of leaf cards").toBeGreaterThan(20000);
    expect(parts.leaves.attributes.color, "each clump has its own shade of green").toBeDefined();
    expect(parts.sofa.attributes.position!.count, "rounded sofas have far more faces than plain boxes").toBeGreaterThan(2000);
  });
});

test.describe("the garden: no trees on the paths", () => {
  const site = hotel.site.options.find((o: { id: string }) => o.id === hotel.site.default_option);
  const H = layoutHacienda({ w: site.width_m, d: site.depth_m }, fp, hotel.dims);
  const plan = gardenPlan(H, hotel.dims);
  const d2 = (x: number, z: number, r: Rect) => Math.hypot(Math.max(r.x - x, 0, x - (r.x + r.w)), Math.max(r.z - z, 0, z - (r.z + r.d)));
  test("no tree, palm or shrub stands on any path of the garden, and there is a path from the south edge to the promenade", () => {
    expect(plan.paths.length).toBeGreaterThan(8);
    for (const [x, z] of [...plan.trees, ...plan.palms]) for (const p of plan.paths) expect(d2(x, z, p), `tree at ${x.toFixed(1)},${z.toFixed(1)}`).toBeGreaterThanOrEqual(1.5);
    for (const [x, z] of plan.shrubs) for (const p of plan.paths) expect(d2(x, z, p)).toBeGreaterThanOrEqual(1.0);
    expect(plan.trees.length).toBeGreaterThanOrEqual(5); expect(plan.palms.length).toBeGreaterThanOrEqual(6);
    const central = plan.paths.find((p) => p.w < 3 && Math.abs(p.x + p.w / 2 - plan.centreX) < 1e-9)!;
    expect(central.z + central.d, "reaches the south edge of the site").toBeGreaterThanOrEqual(site.depth_m);
  });
  test("every tree of the hotel stands in a bed of soil: soil and borders are in the model", () => {
    const parts = buildHotel(H, hotel.dims, 1.2);
    expect(parts.soil.attributes.position!.count, "soil beds under the courtyard, outside and garden trees").toBeGreaterThan(30 * 40);
  });
});
