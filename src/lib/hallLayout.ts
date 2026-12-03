/**
 * Plan geometry of the round meeting hall: tiered seating on three sides, stage on the fourth.
 * Pure functions, no three.js, so the numbers can be tested. World polar angle phi: x = r cos(phi), z = r sin(phi).
 * Seating covers `seating_sweep_deg` starting at `seating_start_deg`. The rest is the stage side.
 */
import type { HallDims } from "./model-schema";

const rad = (d: number) => (d * Math.PI) / 180;

export interface Row { index: number; innerRadius: number; outerRadius: number; midRadius: number; topHeight: number }
export interface Seat { x: number; y: number; z: number; phi: number; row: number; block: number }

export function rows(d: HallDims): Row[] {
  return Array.from({ length: d.seat_rows }, (_, k) => {
    const inner = d.arena_radius_m + k * d.row_depth_m;
    return { index: k, innerRadius: inner, outerRadius: inner + d.row_depth_m, midRadius: inner + d.row_depth_m / 2, topHeight: (k + 1) * d.riser_m };
  });
}

/** Aisle centre angles in radians. The first and last sit at the ends of the seating arc. */
export function aisleAngles(d: HallDims): number[] {
  const n = d.aisle_count;
  return Array.from({ length: n }, (_, i) => rad(d.seating_start_deg + (i * d.seating_sweep_deg) / (n - 1)));
}

export function seatingTopHeight(d: HallDims): number { return d.seat_rows * d.riser_m; }
export function seatingOuterRadius(d: HallDims): number { return d.arena_radius_m + d.seat_rows * d.row_depth_m; }
export function concourseWidth(d: HallDims): number { return d.internal_radius_m - seatingOuterRadius(d); }

// ---- the raised ring, the outside stairs and the ramp ----
/** Outer radius of the raised ring: outer face of the wall, plus the buttresses, plus the width of the walkway. */
export function platformOuterRadius(d: HallDims): number { return d.internal_radius_m + d.wall_thickness_m + d.buttress_projection_m + d.platform_width_m; }
/** Number of steps in the outside stairs, from the ground up to the raised ring. */
export function outerStairSteps(d: HallDims): number { return Math.round(d.platform_height_m / d.outer_stairs_riser_m); }
export function outerStairsDepth(d: HallDims): number { return (outerStairSteps(d) - 1) * d.outer_stairs_tread_m + d.outer_stairs_tread_m; }

export interface RampLayout { rIn: number; rOut: number; rCentre: number; length: number; rise: number; phiStart: number; phiEnd: number; slope: number }
/**
 * The ramp runs along the outside of the raised ring and climbs as the angle grows. It starts on the ground at phiStart and meets the ring at phiEnd,
 * just clear of the stairs in front of the entrance (angle pi). Its length is the rise times `ramp_run_per_rise`.
 */
export function rampLayout(d: HallDims): RampLayout {
  const rIn = platformOuterRadius(d), rOut = rIn + d.ramp_width_m, rCentre = (rIn + rOut) / 2;
  const length = d.platform_height_m * d.ramp_run_per_rise;
  const stairsHalf = d.outer_stairs_width_m / 2 / (rIn + outerStairsDepth(d) / 2);
  const phiEnd = Math.PI - stairsHalf - rad(d.ramp_end_gap_deg);
  const phiStart = phiEnd - length / rCentre;
  return { rIn, rOut, rCentre, length, rise: d.platform_height_m, phiStart, phiEnd, slope: d.platform_height_m / length };
}
/** Height of the ramp surface at angle phi (on the ground before phiStart, level with the ring from phiEnd). */
export function rampHeightAt(d: HallDims, phi: number): number {
  const r = rampLayout(d);
  return d.platform_height_m * Math.max(0, Math.min(1, (phi - r.phiStart) / (r.phiEnd - r.phiStart)));
}

/** The stage side: the part of the circle that has no seating, in radians. */
export function stageSector(d: HallDims): { from: number; to: number } {
  return { from: rad(d.seating_start_deg + d.seating_sweep_deg), to: rad(d.seating_start_deg + 360) };
}

export function seats(d: HallDims): Seat[] {
  const out: Seat[] = [];
  const a = aisleAngles(d);
  for (const r of rows(d)) {
    for (let b = 0; b < a.length - 1; b++) {
      const span = a[b + 1]! - a[b]!;
      const usable = span * r.midRadius - d.aisle_width_m;
      const n = Math.max(0, Math.floor(usable / d.seat_width_m));
      const centre = (a[b]! + a[b + 1]!) / 2;
      for (let j = 0; j < n; j++) {
        const phi = centre + (j - (n - 1) / 2) * (d.seat_width_m / r.midRadius);
        out.push({ x: r.midRadius * Math.cos(phi), y: r.topHeight, z: r.midRadius * Math.sin(phi), phi, row: r.index, block: b });
      }
    }
  }
  return out;
}

/** Roof surface height at radius r: a shallow cone through (outer wall face, bond beam top + 0.2). */
export function roofY(d: HallDims, r: number): number {
  const outer = d.internal_radius_m + d.wall_thickness_m;
  return d.wall_height_m + d.bond_beam_depth_m + 0.2 + (outer - r) * Math.tan(rad(d.roof_pitch_deg));
}
export function eaveRadius(d: HallDims): number { return d.internal_radius_m + d.wall_thickness_m + d.roof_overhang_m; }

/** Ceiling height at radius r: a shallow dome rising from the wall to the centre. */
export function ceilingY(d: HallDims, r: number, ceilingInnerRadius = 1.0): number {
  const r0 = d.internal_radius_m - 0.15;
  const t = Math.max(0, Math.min(1, (r0 - r) / (r0 - ceilingInnerRadius)));
  return d.ceiling_edge_height_m + (d.ceiling_centre_height_m - d.ceiling_edge_height_m) * t;
}

/** Height reached by the walls, lift by lift, at progress p from 0 to 1 of the ramming stage. */
export function liftHeight(d: HallDims, liftM: number, p: number): number {
  const total = d.wall_height_m - d.plinth_height_m;
  const lifts = Math.ceil(total / liftM);
  const done = Math.min(lifts, Math.floor(Math.max(0, Math.min(1, p)) * lifts + 1e-9));
  return Math.min(d.wall_height_m, d.plinth_height_m + done * liftM);
}

// ---- stage stairs and ramp ----
/** Number of steps from the hall floor up to the stage. */
export function stageStairSteps(d: HallDims): number { return Math.round(d.stage_height_m / d.stage_stair_riser_m); }
/** Radius where the steps along the front edge of the stage end (the foot of the lowest solid step; the last riser is the floor itself). */
export function stageStairsFootRadius(d: HallDims): number { return d.stage_inner_radius_m - (stageStairSteps(d) - 1) * d.stage_stair_tread_m; }
/** The side edges of the stage run along the radial lines at the ends of the stage sector, from the front edge out to the first row of seats. */
export function stageSideEdgeLength(d: HallDims): number { return d.arena_radius_m - d.stage_inner_radius_m; }
export interface StageRamp { phi: number; length: number; width: number; sTop: number; sBottom: number; slope: number }
/**
 * The stage ramp is a low, gentle slope in the middle of the front of the stage. It starts level with the stage at the front edge
 * (`sTop`, measured from the middle of the hall along the axis of the stage) and runs back across the floor towards the seats opposite.
 */
export function stageRamp(d: HallDims): StageRamp {
  const st = stageSector(d), length = d.stage_height_m * d.stage_ramp_run_per_rise, sTop = d.stage_inner_radius_m;
  return { phi: (st.from + st.to) / 2, length, width: d.stage_ramp_width_m, sTop, sBottom: sTop - length, slope: d.stage_height_m / length };
}

// ---- toilet block on the raised ring, on the side away from the entrance ----
export interface ToiletBlock { rIn: number; rOut: number; phiFrom: number; phiTo: number; height: number; doors: number[] }
export function toiletBlock(d: HallDims): ToiletBlock {
  const rIn = d.internal_radius_m + d.wall_thickness_m, rOut = rIn + d.toilet_depth_m, half = (d.toilet_span_deg * Math.PI) / 360;
  const dh = d.toilet_door_width_m / rOut, gap = (2 * half - 3 * dh) / 4;
  return { rIn, rOut, phiFrom: -half, phiTo: half, height: d.toilet_height_m, doors: [0, 1, 2].map((i) => -half + gap * (i + 1) + dh * (i + 0.5)) };
}
