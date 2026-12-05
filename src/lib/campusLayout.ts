/**
 * Plan layout of the whole campus: the perimeter wall with its gate, towers, guard post and inspection bay, the vehicle barrier line and car park outside,
 * the open ground and the fruit trees inside, and the tours. Pure functions, metres. Plan axes are the hotel's: x east, z south; the hotel and
 * the meeting hall sit inside the rectangle (0,0)-(site.w, site.d). Every size comes from content/models/campus.json.
 *
 * Security notes: nothing here is a security design. The width of the open ground (`standoff_m`), the height of the wall and the place of the barrier line are
 * assumptions for the picture; a qualified security and blast engineer must set them.
 */
import type { HaciendaLayout, HotelDims, Rect, TourStop, V3 } from "./hotelLayout";
import { hotelTour } from "./hotelLayout";
import type { HallDims } from "./model-schema";
import { hallTour } from "./hallTour";

export interface CampusDims {
  standoff_m: number; wall_height_m: number; wall_thickness_m: number; pier_spacing_m: number; pier_width_m: number; pier_proud_m: number;
  tower_size_m: number; tower_height_m: number; gate_width_m: number; gate_height_m: number; gate_tower_width_m: number; gate_depth_m: number;
  ped_gate_offset_m: number; ped_gate_width_m: number; barrier_offset_m: number; bollard_spacing_m: number; gap_m: number;
  parking_depth_m: number; parking_width_m: number; parking_offset_m: number; aisle_m: number; road_width_m: number; drive_width_m: number;
  dropoff_radius_m: number; dropoff_z_m: number; fruit_setback_m: number; shrub_setback_m: number; fruit_spacing_m: number;
  sight_clear_m: number; lamp_spacing_m: number;
}
export type FruitKind = "mango" | "lime" | "lemon" | "orange" | "grapefruit" | "guava" | "papaya" | "date palm" | "tamarind";
export const FRUIT_ORDER: FruitKind[] = ["mango", "lime", "lemon", "orange", "grapefruit", "guava", "papaya", "date palm", "tamarind"];
export interface Stall { x: number; z: number; w: number; d: number; tree: boolean; car: boolean; colour: number; flip: boolean }
export interface CampusLayout {
  site: { w: number; d: number };
  wall: { x0: number; x1: number; z0: number; z1: number; t: number; h: number };       // centre lines of the four wall runs
  gateX: number;
  gate: Rect; gateTowers: Rect[]; ped: Rect; corners: Rect[];
  guard: Rect; bay: Rect;
  drive: Rect; dropoff: { x: number; z: number; r: number }; apron: Rect; road: Rect; aisle: Rect;
  bollards: [number, number][]; planters: [number, number][];
  stalls: Stall[]; lot: Rect[];
  fruit: { x: number; z: number; kind: FruitKind }[]; shrubs: [number, number][]; streetTrees: [number, number][]; lamps: [number, number][];
  barrierZ: number;
}

const rngSeed = (seed: number) => { let s = (seed >>> 0) || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; };

export function layoutCampus(H: HaciendaLayout, c: CampusDims): CampusLayout {
  const S = c.standoff_m, W = H.site.w, D = H.site.d, t = c.wall_thickness_m;
  const wall = { x0: -S, x1: W + S, z0: -S, z1: D + S, t, h: c.wall_height_m };
  const gateX = H.garden.x + H.garden.w / 2;                                                  // the gate is on the axis of the garden, on the side facing the public road (south)
  const gate: Rect = { x: gateX - c.gate_width_m / 2, z: wall.z1 - t / 2, w: c.gate_width_m, d: t };
  const gateTowers: Rect[] = [-1, 1].map((s) => ({ x: s < 0 ? gate.x - c.gate_tower_width_m : gate.x + gate.w, z: wall.z1 - c.gate_depth_m + 0.6, w: c.gate_tower_width_m, d: c.gate_depth_m }));
  const ped: Rect = { x: gateX + c.ped_gate_offset_m - c.ped_gate_width_m / 2, z: wall.z1 - t / 2, w: c.ped_gate_width_m, d: t };
  const ts = c.tower_size_m;
  const corners: Rect[] = [[wall.x0, wall.z0], [wall.x1, wall.z0], [wall.x0, wall.z1], [wall.x1, wall.z1]].map(([x, z]) => ({ x: x! - ts / 2, z: z! - ts / 2, w: ts, d: ts }));
  const inner = wall.z1 - t / 2;                                                              // inner face of the south wall
  const guard: Rect = { x: gateX - 11, z: inner - 16.4, w: 4.2, d: 4.6 };
  const bay: Rect = { x: gateX - 3.6, z: inner - 16.4, w: 7.2, d: 6.2 };
  const drive: Rect = { x: gateX - c.drive_width_m / 2, z: c.dropoff_z_m + c.dropoff_radius_m, w: c.drive_width_m, d: wall.z1 - (c.dropoff_z_m + c.dropoff_radius_m) };
  const dropoff = { x: gateX, z: c.dropoff_z_m, r: c.dropoff_radius_m };
  const barrierZ = wall.z1 + t / 2 + c.barrier_offset_m;
  const bayZ0 = barrierZ + c.parking_offset_m, aisleZ0 = bayZ0 + c.parking_depth_m;
  const aisle: Rect = { x: wall.x0 - 6, z: aisleZ0, w: wall.x1 - wall.x0 + 12, d: c.aisle_m };
  const road: Rect = { x: wall.x0 - 40, z: aisleZ0 + c.aisle_m + 3.2, w: wall.x1 - wall.x0 + 80, d: c.road_width_m };
  const apron: Rect = { x: gateX - c.gap_m / 2, z: wall.z1, w: c.gap_m, d: road.z - wall.z1 };
  // vehicle barrier line outside the wall: bollards close together, with a large planter every so often; open only at the gate and the pedestrian gate
  const bollards: [number, number][] = [], planters: [number, number][] = [];
  const gapsX: [number, number][] = [[gateX - c.gap_m / 2, gateX + c.gap_m / 2], [ped.x + ped.w / 2 - 1.6, ped.x + ped.w / 2 + 1.6]];
  const inGap = (x: number) => gapsX.some(([a, b]) => x > a && x < b);
  let k = 0;
  for (let x = wall.x0 - 1; x <= wall.x1 + 1; x += c.bollard_spacing_m, k++) { if (inGap(x)) continue; if (k % 7 === 3) planters.push([x, barrierZ]); else bollards.push([x, barrierZ]); }
  for (const z of [wall.z0 - t / 2 - c.barrier_offset_m]) for (let x = wall.x0 - 1, j = 0; x <= wall.x1 + 1; x += c.bollard_spacing_m, j++) { if (j % 7 === 3) planters.push([x, z]); else bollards.push([x, z]); }
  for (const x of [wall.x0 - t / 2 - c.barrier_offset_m, wall.x1 + t / 2 + c.barrier_offset_m]) for (let z = wall.z0 - 1, j = 0; z <= wall.z1 + 1; z += c.bollard_spacing_m, j++) { if (j % 7 === 3) planters.push([x, z]); else bollards.push([x, z]); }
  // the car park is inside the wall, along the south side on both sides of the drive: one row of marked bays at right angles to an aisle that runs parallel to the wall.
  // The bays are left empty and marked; a shade tree stands in a bed in every seventh place.
  const stalls: Stall[] = [], lot: Rect[] = [];
  const lotAisleZ = inner - 9.2, lotStallZ = lotAisleZ - c.parking_depth_m;
  const runs: [number, number][] = [[wall.x0 + 10, gateX - 16], [gateX + 16, wall.x1 - 10]];
  for (const [a, b] of runs) {
    let last = a;
    for (let x = a, i = 0; x + c.parking_width_m <= b; x += c.parking_width_m, i++) { stalls.push({ x, z: lotStallZ, w: c.parking_width_m, d: c.parking_depth_m, tree: i % 7 === 6, car: false, colour: 0, flip: false }); last = x + c.parking_width_m; }
    lot.push({ x: a, z: lotStallZ, w: last - a, d: c.parking_depth_m + c.aisle_m });
  }
  lot.push({ x: gateX - 16, z: lotAisleZ, w: 32, d: c.aisle_m });                              // the aisle crosses the drive, south of the inspection bay
  const streetTrees: [number, number][] = stalls.filter((s) => s.tree).map((s) => [s.x + s.w / 2, s.z + s.d * 0.45]);
  // inside the wall: low shrubs against it, fruit trees well back. Nothing within the clear zone of the gate, and nothing near the corner towers.
  const faceN = wall.z0 + t / 2, faceS = wall.z1 - t / 2, faceW = wall.x0 + t / 2, faceE = wall.x1 - t / 2;
  const fruit: CampusLayout["fruit"] = [], shrubs: [number, number][] = [];
  const fs = c.fruit_setback_m, sp = c.fruit_spacing_m, ss = c.shrub_setback_m;
  let n = 0;
  const clearOfGate = (x: number, z: number) => !(Math.abs(x - gateX) < c.sight_clear_m && z > wall.z1 - 30) && !(z > lotStallZ - 2 && (x < gateX - 14 || x > gateX + 14) ) && !(Math.abs(x - (ped.x + ped.w / 2)) < 6 && z > wall.z1 - 14);
  for (let x = wall.x0 + 12; x <= wall.x1 - 12; x += sp) { for (const z of [faceN + fs, faceS - fs]) if (clearOfGate(x, z)) fruit.push({ x, z, kind: FRUIT_ORDER[n++ % FRUIT_ORDER.length]! }); }
  for (let z = wall.z0 + 12 + sp; z <= wall.z1 - 12 - sp; z += sp) { for (const x of [faceW + fs, faceE - fs]) fruit.push({ x, z, kind: FRUIT_ORDER[n++ % FRUIT_ORDER.length]! }); }
  for (let x = wall.x0 + 8; x <= wall.x1 - 8; x += 2.6) { shrubs.push([x, faceN + ss]); if (Math.abs(x - gateX) > c.gate_width_m / 2 + 4 && Math.abs(x - (ped.x + ped.w / 2)) > 3.5) shrubs.push([x, faceS - ss]); }
  for (let z = wall.z0 + 8; z <= wall.z1 - 8; z += 2.6) for (const x of [faceW + ss, faceE - ss]) shrubs.push([x, z]);
  const lamps: [number, number][] = [];
  for (let z = dropoff.z + dropoff.r + 2; z < wall.z1 - 2; z += c.lamp_spacing_m) for (const sx of [-1, 1]) lamps.push([gateX + sx * (c.drive_width_m / 2 + 0.7), z]);
  return { site: { w: W, d: D }, wall, gateX, gate, gateTowers, ped, corners, guard, bay, drive, dropoff, apron, road, aisle, bollards, planters, stalls, lot, fruit, shrubs, streetTrees, lamps, barrierZ };
}

// ---------------------------------------------------------------------------------------------------------------------
// Tours. A tour stop is an orbit round the campus, or a walk at chest height that ends by standing still and turning right round.
// ---------------------------------------------------------------------------------------------------------------------
const shift = (st: TourStop, dx: number, dz: number): TourStop => ({
  ...st,
  orbit: st.orbit ? { ...st.orbit, centre: [st.orbit.centre[0] + dx, st.orbit.centre[1], st.orbit.centre[2] + dz] } : undefined,
  walk: st.walk?.map(([x, y, z]) => [x + dx, y, z + dz] as V3),
});

/** The six date palms round the arrival court: none on the drive that comes in from the gate, none on the path out to the garden. */
export function dropoffPalms(C: CampusLayout): [number, number][] {
  return [0, 35, 145, 180, 215, 325].map((a) => [C.dropoff.x + Math.cos((a * Math.PI) / 180) * (C.dropoff.r + 1.8), C.dropoff.z + Math.sin((a * Math.PI) / 180) * (C.dropoff.r + 1.8)] as [number, number]);
}
export function forecourtWalk(C: CampusLayout): V3[] {
  const gx = C.gateX, z1 = C.wall.z1, az = C.aisle.z + C.aisle.d / 2, y = 1.7;
  return [[gx - 46, y, az], [gx - 20, y, az], [gx - 6, y, az], [gx - 2.2, y, z1 + 13.5], [gx, y, z1 + 10.5]];
}
export function gateWalk(C: CampusLayout): V3[] {
  const gx = C.gateX, z1 = C.wall.z1, y = 1.7, inner = z1 - C.wall.t / 2;
    return [[gx, y, z1 + 10.5], [gx, y, z1 + 4.5], [gx, y, z1 - 0.2], [gx, y, inner - 1.4], [gx, y, C.bay.z + C.bay.d + 0.6], [gx, y, C.bay.z + C.bay.d / 2], [gx, y, C.bay.z - 1.2]];
}
/** Where the camera stands to turn in the arrival court: on the court, south of the fountain, facing the garden. */
export function arrivalStand(C: CampusLayout): V3 { return [C.gateX, 1.7, C.dropoff.z + C.dropoff.r - 1.0]; }
export function arrivalWalk(C: CampusLayout): V3[] {
  const y = 1.7, gx = C.gateX;
  return [...gateWalk(C), arrivalStand(C)];
}

export function campusTour(C: CampusLayout, H: HaciendaLayout, hotel: HotelDims, hall: HallDims): TourStop[] {
  const y = 1.7, gx = C.gateX, cx = C.site.w / 2, cz = C.site.d / 2;
  // the garden walk keeps to the paving: up the central path from the arrival court to the promenade, then along the promenade to the hotel entrance
  const gardenPath: V3[] = [arrivalStand(C), [gx + 2.1, y, C.dropoff.z + 2.1], [gx + 3.0, y, C.dropoff.z], [gx + 2.1, y, C.dropoff.z - 2.1], [gx, y, C.dropoff.z - C.dropoff.r - 0.4], [gx, y, H.hall.cz + 9.5], [gx, y, H.hall.cz + 2.5], [gx - 3, 1.6, H.hall.cz], [gx - 9, 1.6, H.hall.cz], [H.block.x + H.block.w + 3.2, 1.6, H.hall.cz]];
  const hotelStops = hotelTour(H, hotel).filter((s) => ["lobby", "kitchen", "court", "balcony", "restaurant", "room", "bath"].includes(s.id));
  const hallStops = hallTour(hall).filter((s) => ["outside", "approach", "seating", "stage", "ceiling"].includes(s.id)).map((s) => shift(s, H.hall.cx, H.hall.cz));
  const id = (st: TourStop, to: string): TourStop => ({ ...st, id: to });
  const hallMap: Record<string, string> = { outside: "hall-outside", approach: "hall-approach", seating: "hall-seating", stage: "hall-stage", ceiling: "hall-ceiling" };
  return [
    { id: "campus", cut: true, orbit: { centre: [cx, 3, cz], radius: 132, height: 70, from: Math.PI / 2, sweep: Math.PI * 2, seconds: 28 } },
    { id: "forecourt", cut: true, walk: forecourtWalk(C), look: [0, -0.05, -1], pace: 2.2, turnSeconds: 14 },
    { id: "arrival", cut: false, walk: arrivalWalk(C), look: [0, -0.05, -1], pace: 1.6, turnSeconds: 13 },
    { id: "garden", cut: false, walk: gardenPath, pace: 2.0 },
    ...hotelStops,
    ...hallStops.map((s) => id(s, hallMap[s.id]!)),
    { id: "dusk", cut: true, orbit: { centre: [cx, 3, cz], radius: 132, height: 60, from: 1.0, sweep: Math.PI * 1.15, seconds: 16 } },
  ];
}

export function wallTour(C: CampusLayout): TourStop[] {
  const y = 1.7, gx = C.gateX, z1 = C.wall.z1, cx = C.site.w / 2, cz = C.site.d / 2, zo = C.barrierZ + 1.5;
  const tower = C.corners[3]!, top = C.wall.h + 3.2;
  const inZ = z1 - C.wall.t / 2 - 4.6;
  return [
    { id: "wall-overview", cut: true, orbit: { centre: [cx, 3, cz], radius: 128, height: 62, from: Math.PI / 2, sweep: Math.PI * 2, seconds: 24 } },
    { id: "wall-outside", cut: true, walk: [[C.wall.x0 + 10, y, zo], [C.wall.x0 + 40, y, zo], [gx - 22, y, zo]], look: [1, -0.05, -0.2], pace: 2.0, turnSeconds: 14 },
    { id: "wall-gate", cut: true, walk: forecourtWalk(C), look: [0, -0.05, -1], pace: 2.2, turnSeconds: 12 },
    { id: "wall-inspection", cut: false, walk: gateWalk(C), look: [0.6, -0.05, -1], pace: 1.6, turnSeconds: 13 },
    { id: "wall-pedestrian", cut: true, walk: [[C.ped.x + C.ped.w / 2, y, C.aisle.z + 3], [C.ped.x + C.ped.w / 2, y, z1 + 9], [C.ped.x + C.ped.w / 2, y, z1 + 3.4]], look: [0, -0.05, -1], pace: 1.6, turnSeconds: 10 },
    { id: "wall-inside", cut: true, walk: [[gx + 20, y, inZ], [gx + 40, y, inZ], [gx + 60, y, inZ]], look: [1, -0.05, 0.1], pace: 1.8, turnSeconds: 14 },
    { id: "wall-tower", cut: true, walk: [[tower.x + tower.w / 2 - 1.1, top + 1.6, tower.z + tower.d / 2 - 1.1], [tower.x + tower.w / 2 - 1.2, top + 1.6, tower.z + tower.d / 2 - 1.2]], look: [-1, -0.12, -1], turnSeconds: 14 },
    { id: "wall-dusk", cut: true, orbit: { centre: [cx, 3, cz], radius: 128, height: 56, from: 0.8, sweep: Math.PI * 1.2, seconds: 16 } },
  ];
}

/** Anchor points for the notes (hotspot numbers). */
export function campusAnchors(C: CampusLayout): Record<string, V3> {
  const { wall: w } = C;
  return {
    wall: [C.gateX - 28, w.h + 0.6, w.z1], standoff: [C.gateX + 26, 1.4, w.z1 - 12], fruit: [w.x1 - 20, 4.2, w.z0 + 7.5 + 2],
    gate: [C.gateX, 5.4, w.z1 + 0.5], pedestrian: [C.ped.x + C.ped.w / 2, 3.2, w.z1 + 0.5], inspection: [C.gateX, 2.0, C.bay.z + C.bay.d / 2], barrier: [C.gateX - 24, 1.6, C.barrierZ],
    tower: [C.corners[0]!.x + C.corners[0]!.w / 2, w.h + 5, C.corners[0]!.z + C.corners[0]!.d / 2], arrival: [C.dropoff.x, 1.8, C.dropoff.z], road: [C.gateX + 30, 1.2, C.road.z + C.road.d / 2],
  };
}
