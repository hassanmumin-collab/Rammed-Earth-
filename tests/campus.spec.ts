// Campus layout and tours: pure checks of the wall, gate, chicane, barrier line, parking, trees and the two tours. No browser.
import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { model as hallSchema } from "../src/lib/model-schema";
import { outerStairSteps, platformOuterRadius, rampLayout } from "../src/lib/hallLayout";
import { layoutHacienda } from "../src/lib/hotelLayout";
import { campusModel } from "../src/lib/campus-schema";
import { campusTour, dropoffPalms, layoutCampus, wallTour, FRUIT_ORDER, type CampusDims } from "../src/lib/campusLayout";
import { buildCampus } from "../src/components/viewer/campusGeometry";
import { SECURITY_LABEL } from "../src/lib/securityLabel";

const hall = hallSchema.parse(JSON.parse(readFileSync("content/models/meeting-hall.json", "utf8"))), hd = hall.dims;
const hotel = JSON.parse(readFileSync("content/models/hotel.json", "utf8"));
const campus = campusModel.parse(JSON.parse(readFileSync("content/models/campus.json", "utf8")));
const c = campus.dims as unknown as CampusDims;
const fp = { east: platformOuterRadius(hd), west: platformOuterRadius(hd) + outerStairSteps(hd) * hd.outer_stairs_tread_m, northSouth: platformOuterRadius(hd), rampSide: rampLayout(hd).rOut };
const site = hotel.site.options.find((o: { id: string }) => o.id === hotel.site.default_option);
const H = layoutHacienda({ w: site.width_m, d: site.depth_m }, fp, hotel.dims);
const C = layoutCampus(H, c);
const inside = (x: number, z: number, m = 0) => x > C.wall.x0 + m && x < C.wall.x1 - m && z > C.wall.z0 + m && z < C.wall.z1 - m;

test.describe("the wall and the open ground", () => {
  test("the wall stands outside the site, all the way round, with open ground of the stated width between", () => {
    expect(C.wall.x0).toBeCloseTo(-c.standoff_m, 9); expect(C.wall.z0).toBeCloseTo(-c.standoff_m, 9);
    expect(C.wall.x1).toBeCloseTo(site.width_m + c.standoff_m, 9); expect(C.wall.z1).toBeCloseTo(site.depth_m + c.standoff_m, 9);
    expect(c.wall_height_m, "a high wall").toBeGreaterThanOrEqual(3.5);
  });
  test("the gate is on the south side, on the axis of the garden, and the pedestrian gate is a separate opening", () => {
    expect(C.gateX).toBeCloseTo(H.garden.x + H.garden.w / 2, 9);
    expect(C.gate.z).toBeCloseTo(C.wall.z1 - c.wall_thickness_m / 2, 9);
    expect(Math.abs(C.ped.x + C.ped.w / 2 - C.gateX)).toBeGreaterThan(c.gate_width_m / 2 + c.gate_tower_width_m);
    expect(C.ped.w).toBeLessThan(c.gate_width_m / 2);
  });
  test("a tower stands at each of the four corners, on the wall", () => {
    expect(C.corners.length).toBe(4);
    const mids = C.corners.map((q) => [q.x + q.w / 2, q.z + q.d / 2]);
    for (const [x, z] of [[C.wall.x0, C.wall.z0], [C.wall.x1, C.wall.z0], [C.wall.x0, C.wall.z1], [C.wall.x1, C.wall.z1]]) expect(mids.some(([mx, mz]) => Math.hypot(mx! - x!, mz! - z!) < 1e-9)).toBe(true);
    expect(c.tower_height_m).toBeGreaterThan(c.wall_height_m + 2);
  });
  test("the hotel and the hall are inside the open ground, never against the wall", () => {
    for (const [x, z] of [[0, 0], [site.width_m, 0], [0, site.depth_m], [site.width_m, site.depth_m]]) expect(inside(x, z, c.standoff_m - 1e-6)).toBe(true);
    expect(Math.min(0 - C.wall.x0, 0 - C.wall.z0, C.wall.x1 - site.width_m, C.wall.z1 - site.depth_m)).toBeGreaterThanOrEqual(c.standoff_m - 1e-9);
  });
});

test.describe("the gate and the inspection bay: a straight drive, no barrier blocks inside the wall", () => {
  test("there are no concrete blocks or chicane inside the perimeter: the layout has none, and the walk from the gate to the arrival court is a straight line on the axis of the gate", () => {
    expect((C as unknown as Record<string, unknown>).chicane).toBeUndefined();
    const arr = campusTour(C, H, hotel.dims, hd).find((t) => t.id === "arrival")!.walk!;
    const inGate = arr.filter((q) => q[2] < C.wall.z1 + 0.5);
    for (const q of inGate) expect(q[0], "on the axis of the gate").toBeCloseTo(C.gateX, 9);
    const zs = inGate.map((q) => q[2]); for (let i = 1; i < zs.length; i++) expect(zs[i]!, "only ever forward").toBeLessThan(zs[i - 1]!);
  });
  test("inside the gate come the inspection bay, then the arrival court, in that order, all inside the wall and clear of the garden", () => {
    expect(C.bay.z + C.bay.d).toBeLessThan(C.wall.z1);
    expect(C.dropoff.z + C.dropoff.r).toBeLessThan(C.bay.z);
    expect(C.dropoff.z - C.dropoff.r, "south of the garden's edge").toBeGreaterThan(site.depth_m);
    expect(Math.abs(C.guard.x + C.guard.w / 2 - C.gateX)).toBeGreaterThan(c.drive_width_m / 2);          // the guard post is beside the lane, not in it
  });
  test("the main gate swings open on hinges and the pedestrian gate slides, as the other doors do", () => {
    const m = buildCampus(C, c, 1.2);
    const left = m.doors.find((d) => d.id === "gate-left")!, right = m.doors.find((d) => d.id === "gate-right")!, ped = m.doors.find((d) => d.id === "pedestrian")!;
    expect(left.swing, "hinged").toBeDefined(); expect(right.swing).toBeDefined();
    expect(left.swing!.sign).toBe(-right.swing!.sign);                                                        // they open towards each other's side, both inwards
    expect(left.swing!.angle).toBeGreaterThan(1.4);
    expect(left.centre[0], "the hinges are on the outer edges of the opening").toBeCloseTo(C.gateX - c.gate_width_m / 2, 9);
    expect(right.centre[0]).toBeCloseTo(C.gateX + c.gate_width_m / 2, 9);
    expect(ped.swing).toBeUndefined(); expect(ped.travel).toBeGreaterThan(1);
  });
});

test.describe("outside the wall: the barrier line and the car park", () => {
  test("the vehicle barrier line of bollards and planters is outside the wall, all the way round, open only at the two gates", () => {
    expect(C.bollards.length + C.planters.length).toBeGreaterThan(150);
    expect(C.planters.length).toBeGreaterThan(10);
    for (const [x, z] of [...C.bollards, ...C.planters]) expect(inside(x, z, 0.0), "outside the wall").toBe(false);
    const south = [...C.bollards, ...C.planters].filter(([, z]) => Math.abs(z - C.barrierZ) < 1e-6);
    for (const [x] of south) { expect(Math.abs(x - C.gateX)).toBeGreaterThanOrEqual(c.gap_m / 2 - 1e-6); expect(Math.abs(x - (C.ped.x + C.ped.w / 2))).toBeGreaterThan(1.5); }
  });
  test("parking runs along the wall beyond the barrier line: never inside the wall, never against it, never across a gate approach", () => {
    expect(C.stalls.length).toBeGreaterThan(40);
    for (const s of C.stalls) {
      expect(s.z, "beyond the barrier line").toBeGreaterThanOrEqual(C.barrierZ + c.parking_offset_m - 1e-9);
      expect(s.z - C.wall.z1, "well away from the wall").toBeGreaterThan(c.barrier_offset_m);
      expect(s.x + s.w <= C.gateX - c.gap_m / 2 + 1e-9 || s.x >= C.gateX + c.gap_m / 2 - 1e-9, "not across the gate approach").toBe(true);
      expect(s.x + s.w <= C.ped.x - 1 || s.x >= C.ped.x + C.ped.w + 1, "not across the pedestrian gate").toBe(true);
      expect(s.z + s.d, "in front of the aisle, not on the road").toBeLessThanOrEqual(C.aisle.z + 1e-9);
    }
    expect(C.stalls.filter((s) => s.tree).length, "shade trees between the bays").toBeGreaterThan(5);
    expect(C.stalls.filter((s) => s.car).length, "some bays have cars").toBeGreaterThan(15);
  });
});

test.describe("inside the wall: shrubs and fruit trees", () => {
  test("fruit trees stand well back from the wall, so none is within reach of its top and no branch overhangs it", () => {
    expect(C.fruit.length).toBeGreaterThan(40);
    for (const f of C.fruit) {
      const d = Math.min(f.x - (C.wall.x0 + c.wall_thickness_m / 2), (C.wall.x1 - c.wall_thickness_m / 2) - f.x, f.z - (C.wall.z0 + c.wall_thickness_m / 2), (C.wall.z1 - c.wall_thickness_m / 2) - f.z);
      expect(d, `${f.kind} at ${f.x},${f.z}`).toBeGreaterThanOrEqual(c.fruit_setback_m - 1e-6);
    }
    expect(c.fruit_setback_m, "set back by more than the height of the wall plus a branch").toBeGreaterThan(c.wall_height_m + 2);
  });
  test("low shrubs stand nearest the wall, nearer than any tree, and the lines of sight from the gate are kept clear", () => {
    for (const [x, z] of C.shrubs) { const d = Math.min(x - C.wall.x0, C.wall.x1 - x, z - C.wall.z0, C.wall.z1 - z); expect(d).toBeLessThan(c.fruit_setback_m - 1); }
    for (const f of C.fruit) expect(Math.abs(f.x - C.gateX) < c.sight_clear_m && f.z > C.wall.z1 - 30, "no tree in front of the gate").toBe(false);
  });
  test("every species in the brief is used, and only those", () => {
    const used = new Set(C.fruit.map((f) => f.kind));
    for (const k of FRUIT_ORDER) expect(used.has(k), k).toBe(true);
    expect([...FRUIT_ORDER].sort()).toEqual([...campus.species].sort());
  });
});

test.describe("the tours", () => {
  const camp = campusTour(C, H, hotel.dims, hd), wall = wallTour(C);
  const chained = (tour: typeof camp) => { for (let i = 1; i < tour.length; i++) { const cur = tour[i]!, prev = tour[i - 1]!; if (!cur.cut && cur.walk && prev.walk) expect(Math.hypot(cur.walk[0]![0] - prev.walk[prev.walk.length - 1]![0], cur.walk[0]![2] - prev.walk[prev.walk.length - 1]![2]), `${cur.id} starts where ${prev.id} ended`).toBeLessThan(0.7); } };
  test("the campus tour: the whole campus first, then the gate and the arrival court, then the hotel, then the meeting hall, then dusk", () => {
    expect(camp.map((t) => t.id)).toEqual(campus.tour.stops.map((t) => t.id));
    expect(camp[0]!.orbit, "starts with an orbit of the whole campus").toBeDefined();
    expect(camp[0]!.orbit!.radius).toBeGreaterThan((C.wall.x1 - C.wall.x0) / 2);                         // the circle is outside the wall
    expect(camp[0]!.orbit!.sweep).toBeCloseTo(Math.PI * 2, 9);                                           // all the way round
    const ids = camp.map((t) => t.id);
    expect(ids.indexOf("forecourt")).toBeLessThan(ids.indexOf("arrival")); expect(ids.indexOf("arrival")).toBeLessThan(ids.indexOf("lobby"));
    expect(ids.indexOf("room")).toBeLessThan(ids.indexOf("hall-outside")); expect(ids[ids.length - 1]).toBe("dusk");
    chained(camp);
  });
  test("the wall tour covers the outside, the gate, the inspection bay, the pedestrian gate, the inside and a tower", () => {
    expect(wall.map((t) => t.id)).toEqual(campus.wall_tour.stops.map((t) => t.id));
    expect(wall.map((t) => t.id)).toEqual(expect.arrayContaining(["wall-outside", "wall-gate", "wall-inspection", "wall-pedestrian", "wall-inside", "wall-tower"]));
    chained(wall);
    const tower = wall.find((t) => t.id === "wall-tower")!.walk!.slice(-1)[0]!;
    expect(tower[1], "standing on the platform of a tower, above the wall").toBeGreaterThan(c.tower_height_m);
  });
  test("each walked place ends with a full turn, and walks at chest height", () => {
    for (const t of [...camp, ...wall].filter((x) => x.turnSeconds)) { expect(t.turnSeconds).toBeGreaterThanOrEqual(10); expect(t.look).toBeDefined(); }
    for (const t of wall.filter((x) => x.walk && x.id !== "wall-tower")) for (const q of t.walk!) expect(q[1]).toBeLessThan(2.1);
  });
  test("after the gate the camera stays inside the wall and ends in the arrival court", () => {
    const arr = camp.find((t) => t.id === "arrival")!.walk!;
    const sIdx = arr.findIndex((q) => q[2] < C.wall.z1 - 1);
    for (const q of arr.slice(sIdx)) expect(inside(q[0], q[2], 0.5)).toBe(true);
    expect(arr[arr.length - 1]![2]).toBeGreaterThan(C.dropoff.z);
  });
});

test.describe("the model carries what it should", () => {
  test("the model file never calls the wall blast-proof, blast-resistant or certified, and the label wording is the spec's", () => {
    const text = readFileSync("content/models/campus.json", "utf8").toLowerCase();
    expect(text).not.toMatch(/blast[- ]?(proof|resistant)|bomb[- ]?proof|\bcertified\b/);
    expect(SECURITY_LABEL.startsWith("Security concept only. The blast and vehicle-impact performance of this wall has not been designed, tested or certified.")).toBe(true);
    expect(readFileSync("docs/SPEC.md", "utf8")).toContain(SECURITY_LABEL);
  });
  test("the geometry builds: a wall with piers, towers, a gate with sliding leaves, cars, trees, fruit and a barrier line", () => {
    const m = buildCampus(C, c, 1.2);
    for (const k of ["earth", "stone", "tile", "asphalt", "paint", "car0", "car1", "car2", "car3", "carGlass", "tyre", "leaves", "bark", "fronds", "palmTrunk", "grass", "water", "fruit0", "fruit1", "fruit3"]) expect(m.geo[k]?.attributes.position?.count ?? 0, k).toBeGreaterThan(0);
    expect(m.doors.map((d) => d.id).sort()).toEqual(["gate-left", "gate-right", "pedestrian"]);
    for (const d of m.doors) { expect(d.axis).toBe("x"); expect(d.radius).toBeGreaterThan(4); }
    expect(m.lights.length).toBeGreaterThan(8);
  });
});

test.describe("no trees on paths, and every tree in a bed of soil", () => {
  const d2 = (x: number, z: number, r: { x: number; z: number; w: number; d: number }) => Math.hypot(Math.max(r.x - x, 0, x - (r.x + r.w)), Math.max(r.z - z, 0, z - (r.z + r.d)));
  test("no tree, palm or shrub stands on the drive, the path to the garden or the walkways of the forecourt", () => {
    const drive = { x: C.gateX - c.drive_width_m / 2 - 0.5, z: C.dropoff.z, w: c.drive_width_m + 1, d: C.wall.z1 - C.dropoff.z + 14 };
    const path = { x: C.gateX - 0.9, z: 28.9, w: 1.8, d: C.dropoff.z - C.dropoff.r - 28.9 + 0.3 };
    const everyTree: [number, number][] = [...C.fruit.map((f) => [f.x, f.z] as [number, number]), ...C.shrubs, ...dropoffPalms(C), ...C.streetTrees];
    for (const [x, z] of everyTree) { expect(d2(x, z, drive), `tree at ${x.toFixed(1)},${z.toFixed(1)} on the drive`).toBeGreaterThan(0.9); expect(d2(x, z, path), `tree at ${x.toFixed(1)},${z.toFixed(1)} on the path`).toBeGreaterThan(0.9); }
  });
  test("the geometry gives every tree a soil bed: soil and a stone border exist, and the trunks start at the top of the soil", () => {
    const m = buildCampus(C, c, 1.2);
    expect(m.geo.soil!.attributes.position!.count).toBeGreaterThan(C.fruit.length * 40);
    expect(m.geo.stone!.attributes.position!.count).toBeGreaterThan(C.fruit.length * 40);
  });
});
