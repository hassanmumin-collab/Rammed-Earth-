/**
 * The tour of the finished meeting hall: an orbit round the outside, then walks at chest height that end by standing still and turning right round.
 * Pure data in metres. World axes: x east, y up, z south. The entrance is on the west (angle 180 degrees), the stage on the east, the raised ring is
 * `platform_height_m` above the ground, and the arena floor inside is at height 0.
 */
import type { HallDims } from "./model-schema";
import { outerStairSteps, platformOuterRadius, seatingTopHeight } from "./hallLayout";

export type V3 = [number, number, number];
export interface HallTourStop {
  id: string; cut: boolean;                       // `cut`: the camera is moved while the picture fades
  orbit?: { centre: V3; radius: number; height: number; from: number; sweep: number; seconds: number };
  walk?: V3[]; look?: V3; pace?: number; turnSeconds?: number;
}

export function hallTour(d: HallDims): HallTourStop[] {
  const P = d.platform_height_m, eye = 1.6, ring = platformOuterRadius(d), stairs = outerStairSteps(d) * d.outer_stairs_tread_m;
  const xs = -(ring + stairs), xr = -ring, rowTop = seatingTopHeight(d), rows = d.seat_rows, depth = d.row_depth_m, riser = d.riser_m, a0 = d.arena_radius_m;
  const stageR = d.stage_inner_radius_m, rampLen = d.stage_height_m * d.stage_ramp_run_per_rise, rampBottom = stageR - rampLen;
  const rampY = (x: number) => d.stage_height_m * Math.max(0, Math.min(1, (x - rampBottom) / rampLen));
  const aisle: V3[] = [];                                                          // down the middle aisle: eye height follows the tiers
  for (let k = rows - 1; k >= 0; k--) { const x = -(a0 + (k + 0.5) * depth); aisle.push([x, (k + 1) * riser + eye, 0]); }
  const topEye = rowTop + eye, concourseX = -(d.internal_radius_m - 2.0), seatX = -(a0 - 1.8), seatStand: V3 = [seatX, eye + rampY(seatX), 0];
  const stageStand: V3 = [stageR + 3.4, d.stage_height_m + eye, 0], hi: V3 = [d.internal_radius_m - 2.1, P + 3.0, 0];
  return [
    { id: "outside", cut: true, orbit: { centre: [0, 4, 0], radius: 40, height: 15, from: Math.PI, sweep: Math.PI * 2, seconds: 20 } },
    { id: "approach", cut: true, walk: [[xs - 14, eye, 0], [xs - 3, eye, 0], [xs, eye, 0], [xr, P + eye, 0], [xr + 3.4, P + eye, 0], [concourseX, topEye, 0]], look: [1, -0.05, 0], pace: 1.4, turnSeconds: 12 },
    { id: "seating", cut: false, walk: [[concourseX, topEye, 0], [-(a0 + rows * depth) - 0.2, topEye, 0], ...aisle, [-(a0 - 0.5), eye + rampY(-(a0 - 0.5)), 0], seatStand], look: [1, -0.05, 0], turnSeconds: 13 },
    { id: "stage", cut: false, walk: [seatStand, [seatX / 2, rampY(seatX / 2) + eye, 0], [rampBottom + 1.5, rampY(rampBottom + 1.5) + eye, 0], [0, rampY(0) + eye, 0], [stageR - 0.2, d.stage_height_m + eye, 0], stageStand], look: [-1, -0.05, 0], turnSeconds: 13 },
    { id: "ceiling", cut: false, walk: [stageStand, [stageStand[0] + 0.7, stageStand[1], 0]], look: [1, 0.85, 0], turnSeconds: 12 },
    { id: "wide", cut: true, walk: [[hi[0], hi[1], -3.4], [hi[0] + 0.2, hi[1], -1.5], hi], look: [-1, -0.22, 0], pace: 1.2, turnSeconds: 14 },
    { id: "dusk", cut: true, orbit: { centre: [0, 4, 0], radius: 42, height: 13, from: 2.0, sweep: Math.PI * 1.1, seconds: 14 } },
  ];
}
