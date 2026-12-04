/**
 * Plan layout of the single-storey courtyard hotel on the site, next to the meeting hall.
 * Pure functions, metres. Plan axes: x east, z south (the same as the 3D world used for the hall). All sizes come from content/models/hotel.json.
 *
 * Arrangement: the meeting hall stands at the east end of the site with its entrance (west) facing the hotel.
 * The hotel fills the rectangle west of the hall: guest wings along the north and south edges (and optionally the west edge),
 * a block with reception, restaurant and kitchen on the side facing the hall, and the courtyard with the pool in the middle.
 * Every room opens onto a shaded gallery facing the courtyard, and its back (bathroom) is against the edge of the site.
 */
export interface HotelDims { room_width_m: number; room_depth_m: number; gallery_depth_m: number; compact_room_width_m: number; courtyard_min_width_m: number; courtyard_min_depth_m: number; block_depth_m: number; plaza_m: number; hall_edge_gap_m: number; wing_gap_m: number; hall_clearance_m: number; room_min_width_m: number; floors: number; floor_height_m: number; gallery_column_spacing_m: number; stair_count: number; pool_length_m: number; pool_width_m: number; deck_width_m: number; stair_width_m: number; stair_length_m: number; lift_size_m: number; slab_m: number; back_wall_m: number; kitchen_length_m: number; service_length_m: number; window_width_m: number; tree_gap_m: number; restaurant_roof_clear_m: number }
export interface Rect { x: number; z: number; w: number; d: number }
/** The hall's footprint on the ground, as distances from the middle of the hall. `rampSide` is the radius on the south-west side where the ramp runs round the ring. */
export interface HallFootprint { east: number; west: number; northSouth: number; rampSide: number }
export interface HotelLayout {
  ok: boolean; reasons: string[];
  site: { w: number; d: number };
  hall: { cx: number; cz: number } & HallFootprint;
  zone: Rect;                   // the rectangle west of the hall that the hotel can use
  wingDepth: number;
  north: Rect[]; south: Rect[]; west: Rect[];   // guest rooms (room body only; the gallery lies on the courtyard side of each)
  block: Rect;                  // reception, lobby, restaurant, kitchen
  courtyard: Rect;
  roomCount: number;
  usedArea: number;
}

export function wingDepth(d: HotelDims): number { return d.room_depth_m + d.gallery_depth_m; }

/** Smallest distance from a rectangle to the middle of the hall, and the radius the hall needs in that direction (ring, or ring plus ramp or stairs). */
function hallGap(r: Rect, cx: number, cz: number, h: HallFootprint): { dist: number; need: number } {
  const nx = Math.min(Math.max(cx, r.x), r.x + r.w), nz = Math.min(Math.max(cz, r.z), r.z + r.d);
  const dx = nx - cx, dz = nz - cz, dist = Math.hypot(dx, dz);
  const need = dx < 0 && Math.abs(dz) < 3 ? h.west : dx < 0 && dz > 0 ? h.rampSide : h.northSouth;   // stairs on the west axis; ramp on the south-west; ring elsewhere
  return { dist, need };
}

/**
 * Place the hotel for a site of w by d metres. Guest rooms run along the north and south edges wherever the hall leaves room,
 * the reception, restaurant and kitchen block faces the hall's entrance, and the courtyard with the pool lies between.
 * `roomWidth` lets the study compare normal and compact rooms. `westWing` adds rooms along the west edge.
 */
export function layoutHotel(site: { w: number; d: number }, hall: HallFootprint, dims: HotelDims, opts: { roomWidth?: number; westWing?: boolean } = {}): HotelLayout {
  const rw = opts.roomWidth ?? dims.room_width_m, wd = wingDepth(dims), reasons: string[] = [];
  const cx = site.w - hall.east - dims.hall_edge_gap_m, cz = site.d / 2;
  if (site.d < 2 * hall.northSouth + 2 * dims.hall_edge_gap_m) reasons.push("The hall does not fit across the width of the site.");
  const zoneW = Math.max(0, cx - hall.west - dims.plaza_m);
  const zone: Rect = { x: 0, z: 0, w: zoneW, d: site.d };
  const slots = Math.floor(site.w / (rw + dims.wing_gap_m));
  const clearOfHall = (wing: Rect) => { const g = hallGap(wing, cx, cz, hall); return g.dist >= g.need + dims.hall_clearance_m - 1e-9; };
  const strip = (zRoom: number, zWing: number) => {
    const out: Rect[] = [];
    for (let i = 0; i < slots; i++) {
      const x = i * (rw + dims.wing_gap_m);
      if (clearOfHall({ x, z: zWing, w: rw, d: wd })) out.push({ x, z: zRoom, w: rw, d: dims.room_depth_m });
    }
    return out;
  };
  const north = strip(0, 0), south = strip(site.d - dims.room_depth_m, site.d - wd);
  const westN = opts.westWing ? Math.floor(Math.max(0, site.d - 2 * wd) / rw) : 0;
  const west: Rect[] = Array.from({ length: westN }, (_, i) => ({ x: 0, z: wd + i * rw, w: dims.room_depth_m, d: rw }));
  const blockX = Math.max(0, zoneW - dims.block_depth_m);
  const block: Rect = { x: blockX, z: wd, w: Math.min(dims.block_depth_m, zoneW), d: Math.max(0, site.d - 2 * wd) };
  const cxStart = opts.westWing ? wd : 0;
  const courtyard: Rect = { x: cxStart, z: wd, w: Math.max(0, blockX - cxStart), d: Math.max(0, site.d - 2 * wd) };
  if (courtyard.w < dims.courtyard_min_width_m) reasons.push(`The courtyard is ${courtyard.w.toFixed(1)} m wide, less than the minimum for the pool and terrace.`);
  if (courtyard.d < dims.courtyard_min_depth_m) reasons.push(`The courtyard is ${courtyard.d.toFixed(1)} m deep, less than the minimum for the pool and terrace.`);
  const rooms = north.length + south.length + west.length;
  const used = rooms * (rw * wd) + block.w * block.d + courtyard.w * courtyard.d;
  return { ok: reasons.length === 0, reasons, site: { w: site.w, d: site.d }, hall: { cx, cz, ...hall }, zone, wingDepth: wd, north, south, west, block, courtyard, roomCount: rooms, usedArea: used };
}

/** The best arrangement for a site: the most rooms, among arrangements whose courtyard is big enough. */
export function bestLayout(site: { w: number; d: number }, hall: HallFootprint, dims: HotelDims, roomWidth?: number): HotelLayout {
  const tries = [false, true].map((westWing) => layoutHotel(site, hall, dims, { roomWidth, westWing }));
  const good = tries.filter((t) => t.ok).sort((a, b) => b.roomCount - a.roomCount);
  return good[0] ?? tries.sort((a, b) => b.roomCount - a.roomCount)[0]!;
}

// ---------------------------------------------------------------------------------------------------------------------
// The hacienda: rooms on every side of the courtyard, on each of two floors
// ---------------------------------------------------------------------------------------------------------------------
export interface HaciendaLayout {
  ok: boolean; reasons: string[];
  site: { w: number; d: number };
  hall: { cx: number; cz: number } & HallFootprint;
  zone: Rect;                        // the rectangle west of the hall that the hotel occupies
  wingDepth: number; roomWidth: { ns: number; w: number };
  north: Rect[]; south: Rect[]; west: Rect[];      // rooms on each floor (the same plan is repeated)
  block: Rect;                       // ground floor: reception, lobby, restaurant, kitchen. First floor: a terrace over it, facing the hall.
  courtyard: Rect;
  pool: Rect; deck: Rect;
  stairs: Rect[];                    // two stairs in the courtyard corners
  lift: Rect;                        // lift shaft inside the public block, at its courtyard end
  service: Rect;                     // back-of-house beside the lift
  kitchen: Rect;                     // ground floor, next to the lobby
  lobby: Rect;                       // ground floor: entrance, front desk, lounge
  restaurant: Rect;                  // first floor, over the lobby and kitchen: roofed, open at the pool side and the hall side
  link: Rect;                        // covered walkway from the block to the foot of the hall's stairs
  roomsPerFloor: number; floors: number; roomCount: number;
}

/** Rooms are stretched so each wing is filled exactly: n rooms of at least `room_min_width_m`. */
const spread = (len: number, min: number) => { const n = Math.max(0, Math.floor(len / min + 1e-9)); return { n, w: n ? len / n : min }; };

export function layoutHacienda(site: { w: number; d: number }, hall: HallFootprint, dims: HotelDims): HaciendaLayout {
  const wd = wingDepth(dims), reasons: string[] = [];
  const cx = site.w - hall.east - dims.hall_edge_gap_m, cz = site.d / 2;
  if (site.d < 2 * hall.northSouth + 2 * dims.hall_edge_gap_m) reasons.push("The hall does not fit across the width of the site.");
  const zoneW = Math.max(0, cx - hall.west - dims.plaza_m);
  const zone: Rect = { x: 0, z: 0, w: zoneW, d: site.d };
  const ns = spread(zoneW, dims.room_min_width_m), wsz = spread(Math.max(0, site.d - 2 * wd), dims.room_min_width_m);
  const north: Rect[] = Array.from({ length: ns.n }, (_, i) => ({ x: i * ns.w, z: 0, w: ns.w, d: dims.room_depth_m }));
  const south: Rect[] = Array.from({ length: ns.n }, (_, i) => ({ x: i * ns.w, z: site.d - dims.room_depth_m, w: ns.w, d: dims.room_depth_m }));
  const west: Rect[] = Array.from({ length: wsz.n }, (_, i) => ({ x: 0, z: wd + i * wsz.w, w: dims.room_depth_m, d: wsz.w }));
  const blockW = Math.min(dims.block_depth_m, zoneW);
  const block: Rect = { x: zoneW - blockW, z: wd, w: blockW, d: Math.max(0, site.d - 2 * wd) };
  const courtyard: Rect = { x: wd, z: wd, w: Math.max(0, zoneW - blockW - wd), d: Math.max(0, site.d - 2 * wd) };
  if (courtyard.w < dims.courtyard_min_width_m) reasons.push(`The courtyard is ${courtyard.w.toFixed(1)} m wide, less than the minimum for the pool and terrace.`);
  if (courtyard.d < dims.courtyard_min_depth_m) reasons.push(`The courtyard is ${courtyard.d.toFixed(1)} m deep, less than the minimum for the pool and terrace.`);
  const pool: Rect = { x: courtyard.x + (courtyard.w - dims.pool_width_m) / 2, z: courtyard.z + (courtyard.d - dims.pool_length_m) / 2, w: dims.pool_width_m, d: dims.pool_length_m };
  const deck: Rect = { x: pool.x - dims.deck_width_m, z: pool.z - dims.deck_width_m, w: pool.w + 2 * dims.deck_width_m, d: pool.d + 2 * dims.deck_width_m };
  const sw = dims.stair_width_m, sd = dims.stair_length_m;   // two switchback stairs in opposite courtyard corners, each meeting a gallery
  const stairs: Rect[] = [{ x: courtyard.x, z: courtyard.z, w: sw, d: sd }, { x: courtyard.x + courtyard.w - sw, z: courtyard.z + courtyard.d - sd, w: sw, d: sd }];
  const lift: Rect = { x: block.x, z: block.z, w: dims.lift_size_m, d: dims.lift_size_m };
  const service: Rect = { x: block.x + dims.lift_size_m, z: block.z, w: Math.max(0, block.w - dims.lift_size_m), d: dims.service_length_m };
  const kitchen: Rect = { x: block.x, z: block.z + dims.service_length_m, w: block.w, d: dims.kitchen_length_m };
  const lobby: Rect = { x: block.x, z: kitchen.z + kitchen.d, w: block.w, d: Math.max(0, block.z + block.d - (kitchen.z + kitchen.d)) };
  const restaurant: Rect = { ...block };
  const link: Rect = { x: zoneW, z: cz - 1.25, w: Math.max(0, cx - hall.west - zoneW), d: 2.5 };
  const per = north.length + south.length + west.length;
  return { ok: reasons.length === 0, reasons, site: { w: site.w, d: site.d }, hall: { cx, cz, ...hall }, zone, wingDepth: wd, roomWidth: { ns: ns.w, w: wsz.w }, north, south, west, block, courtyard, pool, deck, stairs, lift, service, kitchen, lobby, restaurant, link, roomsPerFloor: per, floors: dims.floors, roomCount: per * dims.floors };
}

/** The guest room that is furnished in the 3D model: the third room of the north wing, on the ground floor. */
export function showcaseRoom(H: HaciendaLayout): Rect { return H.north[Math.min(2, H.north.length - 1)]!; }

export type V3 = [number, number, number];
export interface HotelView { id: string; position: V3; target: V3 }
/** Camera views and the points where the notes sit, worked out from the layout so they follow the plan if the site changes. */
export function hotelViews(H: HaciendaLayout, dims: HotelDims): { views: HotelView[]; anchors: Record<string, V3> } {
  const fh = dims.floor_height_m, wd = H.wingDepth, c = H.courtyard, r = showcaseRoom(H), rd = dims.room_depth_m;
  const uc = r.x + r.w / 2, cz = H.hall.cz;
  const cxm = c.x + c.w / 2, czm = c.z + c.d / 2;
  const ub = r.x + r.w - 0.15, bx0 = r.x + 1.75;                      // right wall of the room, left wall of the bathroom
  const anchors: Record<string, V3> = {
    courtyard: [cxm, 1.3, czm + 4], arcade: [H.north[Math.min(5, H.north.length - 1)]!.x + 2, 2.6, wd - 0.2], balcony: [H.north[Math.min(3, H.north.length - 1)]!.x + 2, fh + 1.5, wd - 0.2],
    windows: [H.north[Math.min(4, H.north.length - 1)]!.x + H.north[0]!.w / 2, 2.0, -0.4],
    pool: [H.pool.x + H.pool.w / 2, 0.7, H.pool.z + H.pool.d / 2], stairs: [H.stairs[0]!.x + 1.2, fh * 0.5 + 0.8, H.stairs[0]!.z + 1.6],
    lift: [H.lift.x + H.lift.w / 2, fh + 3.4, H.lift.z + H.lift.d / 2], restaurant: [H.block.x + H.block.w / 2, fh + 2.2, H.lobby.z + 3],
    reception: [H.lobby.x + 4.4, 2.0, H.lobby.z + 0.9], kitchen: [H.kitchen.x + H.kitchen.w / 2, 2.4, H.kitchen.z + H.kitchen.d / 2],
    lobby: [H.zone.w + 0.4, 2.3, cz], link: [H.link.x + H.link.w / 2, 3.7, cz], room: [r.x + 1.3, 2.2, 2.4], bathroom: [(bx0 + ub) / 2, 2.1, 5.0], hall: [H.hall.cx, 9.5, H.hall.cz],
  };
  const lookAt = (p: V3, dir: V3): V3 => [p[0] + dir[0], p[1] + dir[1], p[2] + dir[2]];
  const views: HotelView[] = [
    { id: "aerial", position: [-22, 36, 62], target: [32, 0, 20] },
    { id: "courtyard", position: [c.x + c.w - 2.6, 1.7, c.z + c.d - 1.4], target: [c.x + 3.5, 2.8, c.z + 4] },
    { id: "balcony", position: [wd - 1.0, fh + 1.6, c.z + 3], target: [c.x + c.w - 1, fh + 1.0, c.z + c.d - 3] },
    { id: "entrance", position: [H.zone.w + 2.4, 1.7, cz - 7.5], target: [H.zone.w - 1, 2.5, cz + 0.5] },
    // 360 views: the camera stands still at the middle of the space at chest level and turns on the spot
    { id: "lobby", position: [H.lobby.x + 4.2, 1.6, H.lobby.z + 7.4], target: lookAt([H.lobby.x + 4.2, 1.6, H.lobby.z + 7.4], [0, -0.05, -1]) },
    { id: "kitchen", position: [H.kitchen.x + 4.2, 1.6, H.kitchen.z + 3.4], target: lookAt([H.kitchen.x + 4.2, 1.6, H.kitchen.z + 3.4], [-1, -0.05, 0]) },
    { id: "restaurant", position: [H.block.x + H.block.w / 2, fh + 1.6, H.lobby.z + 3], target: lookAt([H.block.x + H.block.w / 2, fh + 1.6, H.lobby.z + 3], [-1, -0.05, 0]) },
    { id: "room", position: [r.x + 1.2, 1.55, 2.4], target: lookAt([r.x + 1.2, 1.55, 2.4], [1, -0.05, 0]) },
    { id: "bath", position: [bx0 + 0.7, 1.45, 4.95], target: lookAt([bx0 + 0.7, 1.45, 4.95], [0.6, -0.08, 1]) },
    { id: "night", position: [-22, 36, 62], target: [32, 0, 20] },
  ];
  return { views, anchors };
}
