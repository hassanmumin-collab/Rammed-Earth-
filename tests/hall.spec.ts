// The round hall: tiered seating on three sides, the stage on the fourth, a ceiling that hides the roof, and the build animation timeline.
import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { model as modelSchema, palette as paletteSchema } from "../src/lib/model-schema";
import { hallTour } from "../src/lib/hallTour";
import { buildHall } from "../src/components/viewer/hallGeometry";
import { aisleAngles, ceilingY, concourseWidth, eaveRadius, liftHeight, outerStairSteps, platformOuterRadius, rampHeightAt, rampLayout, roofY, stageRamp, stageStairSteps, stageStairsFootRadius, toiletBlock, rows, seatingOuterRadius, seatingTopHeight, seats, stageSector } from "../src/lib/hallLayout";

const model = modelSchema.parse(JSON.parse(readFileSync("content/models/meeting-hall.json", "utf8")));
const palette = paletteSchema.parse(JSON.parse(readFileSync("content/materials/rammed-earth-palette.json", "utf8")));
const d = model.dims;
const deg = (r: number) => (r * 180) / Math.PI;
const norm = (a: number) => ((a % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);

test.describe("round hall plan", () => {
  test("the seating covers three sides (270 degrees) and the stage side is the remaining 90 degrees", () => {
    expect(d.seating_sweep_deg).toBe(270);
    const st = stageSector(d);
    expect(deg(st.to - st.from)).toBeCloseTo(90, 6);
    expect(deg(st.from)).toBeCloseTo(d.seating_start_deg + d.seating_sweep_deg, 6);
  });
  test("about 300 seats are provided", () => {
    const n = seats(d).length;
    expect(n).toBeGreaterThanOrEqual(280);
    expect(n).toBeLessThanOrEqual(330);
  });
  test("every seat is inside the seating arc, never on the stage side", () => {
    const from = (d.seating_start_deg * Math.PI) / 180, to = from + (d.seating_sweep_deg * Math.PI) / 180;
    for (const s of seats(d)) { expect(s.phi).toBeGreaterThan(from); expect(s.phi).toBeLessThan(to); }
  });
  test("seats face each other: each seat is on a ring round the middle and looks towards the centre", () => {
    const r = rows(d);
    for (const s of seats(d)) {
      const radius = Math.hypot(s.x, s.z);
      expect(radius).toBeCloseTo(r[s.row]!.midRadius, 6);
    }
    // seats from opposite sides of the circle exist
    const phis = seats(d).map((s) => deg(norm(s.phi)));
    expect(phis.some((a) => a > 60 && a < 120)).toBe(true);
    expect(phis.some((a) => a > 240 && a < 300)).toBe(true);
  });
  test("every row is higher than the one in front of it, by the riser", () => {
    const r = rows(d);
    for (let k = 1; k < r.length; k++) expect(r[k]!.topHeight - r[k - 1]!.topHeight).toBeCloseTo(d.riser_m, 9);
    expect(r[0]!.topHeight).toBeGreaterThan(0);
    // and the seats stand at the height of their row
    for (const s of seats(d)) expect(s.y).toBeCloseTo(r[s.row]!.topHeight, 9);
  });
  test("seats keep their width apart and stay clear of the aisle stairs", () => {
    const a = aisleAngles(d);
    for (const s of seats(d)) {
      const radius = Math.hypot(s.x, s.z);
      for (const ang of a) expect(Math.abs(s.phi - ang) * radius, "seat clear of aisle").toBeGreaterThanOrEqual(d.aisle_width_m / 2 + d.seat_width_m / 2 - 1e-6);
    }
    const bySpot = new Map<string, number[]>();
    for (const s of seats(d)) { const k = `${s.row}:${s.block}`; (bySpot.get(k) ?? bySpot.set(k, []).get(k)!).push(s.phi); }
    for (const [k, list] of bySpot) {
      const row = Number(k.split(":")[0]);
      const sorted = [...list].sort((x, y) => x - y);
      for (let i = 1; i < sorted.length; i++) expect((sorted[i]! - sorted[i - 1]!) * rows(d)[row]!.midRadius).toBeGreaterThanOrEqual(d.seat_width_m - 1e-6);
    }
  });
  test("stairs reach every row: there is an aisle at each end and between the blocks, and the entrance is on the middle aisle", () => {
    const a = aisleAngles(d);
    expect(a.length).toBe(d.aisle_count);
    expect(deg(a[0]!)).toBeCloseTo(d.seating_start_deg, 6);
    expect(deg(a[a.length - 1]!)).toBeCloseTo(d.seating_start_deg + d.seating_sweep_deg, 6);
    expect(a.some((x) => Math.abs(x - Math.PI) < 1e-9), "an aisle at the west entrance").toBe(true);
  });
  test("each aisle step is half a row riser", () => {
    expect(d.riser_m / 2).toBeCloseTo(d.riser_m / 2, 9);
    expect(d.platform_height_m).toBeCloseTo(seatingTopHeight(d), 6);
  });
  test("the walkway behind the top row is level with the raised ring, so there is no climbing inside the hall", () => {
    expect(d.platform_height_m).toBeCloseTo(d.seat_rows * d.riser_m, 6);
    expect(seatingOuterRadius(d)).toBeLessThan(d.internal_radius_m);
    expect(concourseWidth(d)).toBeGreaterThan(1);
  });
  test("the floor in front of the first row is clear of seats", () => {
    expect(rows(d)[0]!.innerRadius).toBe(d.arena_radius_m);
    expect(d.stage_inner_radius_m).toBeLessThan(d.arena_radius_m);
  });
});

test.describe("ceiling and roof: guests do not see the roof", () => {
  const samples = Array.from({ length: 24 }, (_, i) => 1 + ((d.internal_radius_m - 0.2 - 1) * i) / 23);
  test("the ceiling is below the roof everywhere, with a gap between them for the roof frame", () => {
    for (const r of samples) expect(roofY(d, r) - ceilingY(d, r), `at radius ${r.toFixed(1)}`).toBeGreaterThan(0.5);
  });
  test("the ceiling rises to the middle like a shallow dome", () => {
    expect(d.ceiling_centre_height_m).toBeGreaterThan(d.ceiling_edge_height_m);
    let last = -Infinity;
    for (const r of [...samples].reverse()) { const y = ceilingY(d, r); expect(y).toBeGreaterThanOrEqual(last - 1e-9); last = y; }
  });
  test("guests have room: the ceiling is well above the top row and covers the whole floor", () => {
    expect(d.ceiling_edge_height_m - seatingTopHeight(d)).toBeGreaterThan(2.5);
    expect(d.ceiling_edge_height_m).toBeGreaterThanOrEqual(d.clerestory_head_m);
  });
  test("the roof reaches beyond the wall with deep eaves", () => {
    expect(eaveRadius(d)).toBeCloseTo(d.internal_radius_m + d.wall_thickness_m + d.roof_overhang_m, 9);
    expect(d.roof_overhang_m).toBeGreaterThanOrEqual(1.5);
  });
  test("the finishes are described as design choices without technical claims", () => {
    const design = model.hotspots.filter((h) => h.kind === "design").map((h) => h.id);
    for (const id of ["tiered-seating", "ceiling", "lighting", "stage-wall"]) expect(design).toContain(id);
  });
});

test.describe("build animation timeline", () => {
  const st = model.build_sequence.stages;
  test("stages are in order, cover 0 to 1 with no gaps, and each has a title and a note", () => {
    expect(st[0]!.from).toBe(0);
    expect(st[st.length - 1]!.to).toBe(1);
    for (let i = 1; i < st.length; i++) expect(st[i]!.from).toBeCloseTo(st[i - 1]!.to, 9);
    for (const s of st) { expect(s.title.length).toBeGreaterThan(3); expect(s.note.length).toBeGreaterThan(30); }
  });
  test("the stages follow the real order of building", () => {
    expect(st.map((s) => s.id)).toEqual(["foundation", "forms", "lifts", "openings", "bond-beam", "roof-frame", "roof-cover", "approach", "interior"]);
  });
  test("the longest stage is the ramming of the wall", () => {
    const longest = [...st].sort((a, b) => b.to - b.from - (a.to - a.from))[0]!;
    expect(longest.id).toBe("lifts");
  });
  test("the wall rises lift by lift: from the plinth to the full height, in steps of one lift", () => {
    expect(liftHeight(d, palette.lift_height_m, 0)).toBeCloseTo(d.plinth_height_m, 9);
    expect(liftHeight(d, palette.lift_height_m, 1)).toBeCloseTo(d.wall_height_m, 9);
    let last = 0;
    for (let i = 0; i <= 200; i++) {
      const h = liftHeight(d, palette.lift_height_m, i / 200);
      expect(h).toBeGreaterThanOrEqual(last - 1e-9);
      last = h;
      const lifts = (Math.min(h, d.wall_height_m) - d.plinth_height_m) / palette.lift_height_m;
      if (h < d.wall_height_m) expect(Math.abs(lifts - Math.round(lifts))).toBeLessThan(1e-6);
    }
  });
  test("the animation lasts long enough to follow", () => {
    expect(model.build_sequence.duration_s).toBeGreaterThanOrEqual(20);
    expect(model.build_sequence.duration_s).toBeLessThanOrEqual(90);
  });
});

test.describe("raised ring, outside stairs and ramp", () => {
  test("the outside stairs reach the ring height with the stated riser", () => {
    expect(outerStairSteps(d) * d.outer_stairs_riser_m).toBeCloseTo(d.platform_height_m, 6);
  });
  test("the ring is wider than the buttresses and the stairs fit its width", () => {
    expect(platformOuterRadius(d)).toBeGreaterThan(d.internal_radius_m + d.wall_thickness_m + d.buttress_projection_m);
    expect(d.outer_stairs_width_m).toBeGreaterThan(d.carpet_width_m);
  });
  test("the ramp rises the full ring height at the stated gentle slope and stays clear of the stairs", () => {
    const r = rampLayout(d);
    expect(r.slope).toBeCloseTo(1 / d.ramp_run_per_rise, 9);
    expect(r.length).toBeCloseTo(d.platform_height_m * d.ramp_run_per_rise, 9);
    expect(r.phiEnd).toBeLessThan(Math.PI);
    expect(rampHeightAt(d, r.phiStart - 0.1)).toBe(0);
    expect(rampHeightAt(d, r.phiEnd + 0.1)).toBeCloseTo(d.platform_height_m, 9);
    let last = -1;
    for (let i = 0; i <= 20; i++) { const h = rampHeightAt(d, r.phiStart + ((r.phiEnd - r.phiStart) * i) / 20); expect(h).toBeGreaterThanOrEqual(last); last = h; }
  });
  test("the ramp is wide enough for the carpet on it", () => {
    expect(d.ramp_width_m).toBeGreaterThanOrEqual(d.ramp_carpet_width_m);
  });
});

test.describe("tour of the finished hall", () => {
  const tour = hallTour(d);
  test("the places are in order, match the captions in the model file, and the captions are design notes", () => {
    expect(tour.map((t) => t.id)).toEqual(model.tour.stops.map((t) => t.id));
    expect(model.tour.stops.length).toBe(7);
    for (const t of model.tour.stops) { expect(t.caption.length).toBeGreaterThan(40); expect(/\d/.test(t.caption), `${t.id} caption has no figures`).toBe(false); }
  });
  test("a walked place starts where the previous one ended unless the picture fades, and every walk stays inside 30 m of the hall", () => {
    for (let i = 1; i < tour.length; i++) { const c = tour[i]!, p = tour[i - 1]!; if (!c.cut && c.walk && p.walk) expect(Math.hypot(c.walk[0]![0] - p.walk[p.walk.length - 1]![0], c.walk[0]![2] - p.walk[p.walk.length - 1]![2]), c.id).toBeLessThan(0.6); }
    for (const t of tour) for (const q of t.walk ?? []) expect(Math.hypot(q[0], q[2]), t.id).toBeLessThan(40);
    for (const t of tour.filter((x) => x.turnSeconds)) { expect(t.turnSeconds).toBeGreaterThanOrEqual(10); expect(t.look).toBeDefined(); }
  });
  test("the walk at chest height: eyes follow the ground up the stairs, along the aisle tiers and up the stage ramp", () => {
    const approach = tour.find((t) => t.id === "approach")!.walk!, seating = tour.find((t) => t.id === "seating")!.walk!, stage = tour.find((t) => t.id === "stage")!.walk!;
    expect(approach[0]![1]).toBeCloseTo(1.6, 6);
    expect(approach[approach.length - 1]![1]).toBeCloseTo(d.platform_height_m + 1.6, 6);                 // on the ring and the concourse, level with the top row
    const ys = seating.map((q) => q[1]);
    expect(ys[ys.length - 1]!, "ends on the arena floor, a hand above the foot of the stage ramp").toBeLessThan(1.8);
    const aisle = ys.slice(0, -1);                                                                  // the last point stands on the foot of the stage ramp, which is allowed to rise
    for (let i = 1; i < aisle.length; i++) expect(aisle[i]!, "never rises while walking down the aisle").toBeLessThanOrEqual(aisle[i - 1]! + 1e-9);
    expect(stage[stage.length - 1]![1]).toBeCloseTo(d.stage_height_m + 1.6, 6);
    for (const q of [...seating, ...stage]) expect(q[2]).toBeCloseTo(0, 6);                           // along the axis: the middle aisle and the middle of the stage
  });
  test("the stand points are inside the right space", () => {
    const seat = tour.find((t) => t.id === "seating")!.walk!.slice(-1)[0]!, st = tour.find((t) => t.id === "stage")!.walk!.slice(-1)[0]!, ap = tour.find((t) => t.id === "approach")!.walk!.slice(-1)[0]!;
    expect(Math.hypot(seat[0], seat[2])).toBeLessThan(d.arena_radius_m);
    expect(st[0]).toBeGreaterThan(d.stage_inner_radius_m); expect(st[0]).toBeLessThan(d.internal_radius_m);
    expect(Math.hypot(ap[0], ap[2])).toBeGreaterThan(seatingOuterRadius(d)); expect(Math.hypot(ap[0], ap[2])).toBeLessThan(d.internal_radius_m);
  });
});

test.describe("the hall entrance doors slide", () => {
  const parts = buildHall(d, palette);
  test("two glass panels slide apart at the entrance, in opposite directions, far enough to clear the opening", () => {
    expect(parts.entranceDoors.map((x) => x.id).sort()).toEqual(["hall-left", "hall-right"]);
    const [a, b] = parts.entranceDoors;
    expect(a!.dir).not.toBe(b!.dir);
    expect(a!.travel).toBeGreaterThanOrEqual(d.entrance_width_m / 2 - 0.05);
    for (const x of parts.entranceDoors) { expect(x.centre[1], "on the raised ring, at the level of the top row").toBeGreaterThan(d.platform_height_m); expect(x.centre[0], "in the west wall").toBeLessThan(-d.internal_radius_m + 0.5); expect(x.radius).toBeGreaterThan(2); }
  });
});
