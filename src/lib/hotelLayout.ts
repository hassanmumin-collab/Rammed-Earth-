/**
 * Plan layout of the single-storey courtyard hotel on the site, next to the meeting hall.
 * Pure functions, metres. Plan axes: x east, z south (the same as the 3D world used for the hall). All sizes come from content/models/hotel.json.
 *
 * Arrangement: the meeting hall stands at the east end of the site with its entrance (west) facing the hotel.
 * The hotel fills the rectangle west of the hall: guest wings along the north and south edges (and optionally the west edge),
 * a block with reception, restaurant and kitchen on the side facing the hall, and the courtyard with the pool in the middle.
 * Every room opens onto a shaded gallery facing the courtyard, and its back (bathroom) is against the edge of the site.
 */
export interface HotelDims { room_width_m: number; room_depth_m: number; gallery_depth_m: number; compact_room_width_m: number; courtyard_min_width_m: number; courtyard_min_depth_m: number; block_depth_m: number; plaza_m: number; hall_edge_gap_m: number; wing_gap_m: number; hall_clearance_m: number; room_min_width_m: number; floors: number; floor_height_m: number; gallery_column_spacing_m: number; stair_count: number; pool_length_m: number; pool_width_m: number; deck_width_m: number; stair_width_m: number; stair_length_m: number; lift_size_m: number; slab_m: number; back_wall_m: number; garden_m: number; promenade_width_m: number; garden_pool_width_m: number; lantern_spacing_m: number; kitchen_length_m: number; service_length_m: number; window_width_m: number; tree_gap_m: number; restaurant_roof_clear_m: number }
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
  const zoneW = Math.max(0, cx - hall.west - dims.plaza_m - dims.garden_m);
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
  garden: Rect;                      // landscaped garden between the hotel and the hall, with the promenade on the axis
  roomsPerFloor: number; floors: number; roomCount: number;
}

/** Rooms are stretched so each wing is filled exactly: n rooms of at least `room_min_width_m`. */
const spread = (len: number, min: number) => { const n = Math.max(0, Math.floor(len / min + 1e-9)); return { n, w: n ? len / n : min }; };

export function layoutHacienda(site: { w: number; d: number }, hall: HallFootprint, dims: HotelDims): HaciendaLayout {
  const wd = wingDepth(dims), reasons: string[] = [];
  const cx = site.w - hall.east - dims.hall_edge_gap_m, cz = site.d / 2;
  if (site.d < 2 * hall.northSouth + 2 * dims.hall_edge_gap_m) reasons.push("The hall does not fit across the width of the site.");
  const zoneW = Math.max(0, cx - hall.west - dims.plaza_m - dims.garden_m);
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
  const garden: Rect = { x: zoneW, z: 0, w: Math.max(0, cx - hall.west - zoneW), d: site.d };
  const per = north.length + south.length + west.length;
  return { ok: reasons.length === 0, reasons, site: { w: site.w, d: site.d }, hall: { cx, cz, ...hall }, zone, wingDepth: wd, roomWidth: { ns: ns.w, w: wsz.w }, north, south, west, block, courtyard, pool, deck, stairs, lift, service, kitchen, lobby, restaurant, link, garden, roomsPerFloor: per, floors: dims.floors, roomCount: per * dims.floors };
}

/** The guest room that is furnished in the 3D model: the third room of the north wing, on the ground floor. */
export function showcaseRoom(H: HaciendaLayout): Rect { return H.north[Math.min(2, H.north.length - 1)]!; }

export type V3 = [number, number, number];
export interface HotelView { id: string; position: V3; target: V3; fov: number }

/**
 * Every room has a bathroom in the corner beside the door wall, with no outer wall, so no window. Its fan draws air into a small vertical shaft
 * in the corner of the bathroom. The room above has the same bathroom in the same place, so one shaft serves both, and it ends in a chimney with a cap on the roof.
 * Wing coordinates: u along the wing, v from the outer wall towards the courtyard.
 */
export function bathroomShaft(uEnd: number, dims: HotelDims): { u: [number, number]; v: [number, number] } {
  return { u: [uEnd - 0.45, uEnd - 0.15], v: [dims.room_depth_m - 0.3, dims.room_depth_m] };
}
/** Plan position of the roof chimney of every room's shaft (the same wing mapping as the rooms use). */
export function ventStacks(H: HaciendaLayout, dims: HotelDims): { x: number; z: number; wing: "n" | "s" | "w" }[] {
  const out: { x: number; z: number; wing: "n" | "s" | "w" }[] = [];
  const D = H.site.d, rd = dims.room_depth_m;
  for (const r of H.north) { const s = bathroomShaft(r.x + r.w, dims); out.push({ x: (s.u[0] + s.u[1]) / 2, z: rd - 0.15, wing: "n" }); }
  for (const r of H.south) { const s = bathroomShaft(r.x + r.w, dims); out.push({ x: (s.u[0] + s.u[1]) / 2, z: D - (rd - 0.15), wing: "s" }); }
  for (const r of H.west) { const s = bathroomShaft(r.z + r.d, dims); out.push({ x: rd - 0.15, z: (s.u[0] + s.u[1]) / 2, wing: "w" }); }
  return out;
}

/** Camera views and the points where the notes sit, worked out from the layout so they follow the plan if the site changes. */
export function hotelViews(H: HaciendaLayout, dims: HotelDims): { views: HotelView[]; anchors: Record<string, V3> } {
  const fh = dims.floor_height_m, wd = H.wingDepth, c = H.courtyard, r = showcaseRoom(H), rd = dims.room_depth_m;
  const cz = H.hall.cz, cxm = c.x + c.w / 2, czm = c.z + c.d / 2;
  const B = H.block, E = B.x + B.w, Lb = H.lobby, Kt = H.kitchen, Lf = H.lift, G = H.garden, mx = H.site.w / 2;
  const ub = r.x + r.w - 0.15, bx0 = r.x + 1.75, doorU = r.x + 0.12 * r.w + 0.5;
  const anchors: Record<string, V3> = {
    courtyard: [cxm, 1.3, czm + 4], arcade: [H.north[Math.min(5, H.north.length - 1)]!.x + 2, 2.6, wd - 0.2], balcony: [H.north[Math.min(3, H.north.length - 1)]!.x + 2, fh + 1.5, wd - 0.2],
    windows: [H.north[Math.min(4, H.north.length - 1)]!.x + H.north[0]!.w / 2, 2.0, -0.4],
    pool: [H.pool.x + H.pool.w / 2, 0.7, H.pool.z + H.pool.d / 2], stairs: [H.stairs[0]!.x + 1.2, fh * 0.5 + 0.8, H.stairs[0]!.z + 1.6],
    lift: [Lf.x + Lf.w / 2, fh + 3.4, Lf.z + Lf.d / 2], restaurant: [B.x + B.w / 2, fh + 2.2, Lb.z + 3],
    reception: [Lb.x + 4.4, 2.0, Lb.z + 0.9], kitchen: [Kt.x + Kt.w / 2, 2.4, Kt.z + Kt.d / 2], garden: [G.x + G.w / 2, 1.8, cz - 11],
    lobby: [H.zone.w + 0.4, 2.3, cz], link: [G.x + G.w * 0.25, 3.7, cz], room: [r.x + 1.3, 2.2, 2.4], bathroom: [(bx0 + ub) / 2, 2.1, 5.0],
    ventilation: [ub - 0.3, 2.45, rd - 0.45], hall: [H.hall.cx, 9.5, H.hall.cz],
  };
  const views: HotelView[] = [{ id: "aerial", position: [mx - 72, 46, 80], target: [mx + 2, 0, 20], fov: 50 }];
  return { views, anchors };
}

/** One stop of the tour: either a slow orbit round the site from above, or a walk at chest height along a path that ends by standing still and turning right round. */
export interface TourStop {
  id: string; cut: boolean;                       // `cut`: the camera is moved while the picture fades, not walked
  orbit?: { centre: V3; radius: number; height: number; from: number; sweep: number; seconds: number };
  walk?: V3[]; look?: V3; pace?: number; turnSeconds?: number;
}
/** The gaps in the first-floor balcony rail: where each stair arrives, and a gap that joins the north and south galleries to the restaurant terrace. */
export function railGaps(H: HaciendaLayout, dims: HotelDims): { n: [number, number][]; s: [number, number][] } {
  const half = H.stairs[0]!.w / 2, B = H.block, out = { n: [] as [number, number][], s: [] as [number, number][] };
  const s0 = H.stairs[0]!, s1 = H.stairs[1]!;
  out.n.push([s0.x + half, s0.x + s0.w]); out.s.push([s1.x + half, s1.x + s1.w]);
  out.n.push([B.x + 3.0, B.x + 5.0]); out.s.push([B.x + 3.0, B.x + 5.0]);
  void dims;
  return out;
}

export function hotelTour(H: HaciendaLayout, dims: HotelDims): TourStop[] {
  const fh = dims.floor_height_m, rd = dims.room_depth_m, wd = H.wingDepth, c = H.courtyard, r = showcaseRoom(H);
  const cz = H.hall.cz, B = H.block, E = B.x + B.w, Lb = H.lobby, Kt = H.kitchen, Lf = H.lift, G = H.garden, mx = H.site.w / 2;
  const bx0 = r.x + 1.75, doorU = r.x + 0.12 * r.w + 0.5, st0 = H.stairs[0]!, half = st0.w / 2, y1 = 1.6, y2 = fh + 1.6;
  const roomStand: V3 = [r.x + 0.93, 1.55, 2.7], bathStand: V3 = [bx0 + 0.56, 1.5, 5.05];
  const lobbyStand: V3 = [Lb.x + 4.2, y1, cz + 2.6], kitchenStand: V3 = [Kt.x + 3.2, y1, Kt.z + 1.7], restStand: V3 = [B.x + 3.9, y2, 20.3];
  const door = Lb.z + 6.6, courtStand: V3 = [c.x + 6.0, y1, c.z + 3.5], balStand: V3 = [c.x + 6.0, y2, wd - 1.1];
  const toLobbyDoor: V3[] = [[Kt.x + 1.4, y1, Kt.z + 4.0], [Kt.x + 1.3, y1, Lb.z - 0.8], [Kt.x + 1.3, y1, Lb.z + 0.2], [B.x + 1.8, y1, Lb.z + 3.2]];
  const archX = H.north[Math.min(4, H.north.length - 1)]!.x + H.north[0]!.w / 2;          // the middle of an arch of the north arcade
  const sx = st0.x + half / 2, sx2 = st0.x + half + half / 2, sz = st0.z;                  // the two flights of the first stair
  const gap = B.x + 4.0;
  return [
    { id: "site", cut: true, orbit: { centre: [mx + 4, 3, cz], radius: 68, height: 38, from: 2.1, sweep: Math.PI * 2, seconds: 18 } },
    { id: "garden", cut: true, walk: [[G.x + G.w - 0.5, 1.65, cz], [G.x + G.w * 0.5, 1.65, cz], [E + 3.2, y1, cz]], pace: 2.3 },
    { id: "lobby", cut: false, walk: [[E + 3.2, y1, cz], [E + 0.6, y1, cz], [E - 0.9, y1, cz], [E - 2.6, y1, cz + 0.6], lobbyStand], look: [-0.9, -0.05, 0.4], turnSeconds: 12 },
    { id: "kitchen", cut: false, walk: [lobbyStand, [B.x + 1.8, y1, Lb.z + 3.2], [Kt.x + 1.3, y1, Lb.z + 2.0], [Kt.x + 1.3, y1, Lb.z + 0.2], [Kt.x + 1.3, y1, Lb.z - 0.8], [Kt.x + 1.4, y1, Kt.z + 4.0], [Kt.x + 1.5, y1, Kt.z + 1.7], kitchenStand], look: [0.5, -0.05, 1], turnSeconds: 12 },
    { id: "court", cut: false, walk: [kitchenStand, [Kt.x + 1.5, y1, Kt.z + 1.7], ...toLobbyDoor.slice(0, 3), [B.x + 1.4, y1, Lb.z + 2.4], [B.x + 2.2, y1, Lb.z + 4.5], [B.x + 1.0, y1, door], [B.x - 1.4, y1, door - 0.2], [19.0, y1, door - 2.4], [19.0, y1, c.z + 5.0], [courtStand[0] + 2.4, y1, c.z + 3.7], courtStand], look: [0, -0.12, 1], turnSeconds: 13 },
    { id: "balcony", cut: false, walk: [courtStand, [archX, y1, c.z + 1.2], [archX, y1, wd - 1.1], [sx + 0.4, y1, wd - 0.9], [sx, y1, sz + 0.4], [sx, fh / 2 + y1, sz + 2.8], [(sx + sx2) / 2, fh / 2 + y1, sz + 3.2], [sx2, fh / 2 + y1, sz + 2.8], [sx2, y2, sz + 0.5], [sx2 + 0.1, y2, wd - 1.1], [(sx2 + balStand[0]) / 2, y2, wd - 1.1], balStand], look: [0, -0.2, 1], turnSeconds: 13 },
    { id: "restaurant", cut: false, walk: [balStand, [B.x - 1.0, y2, wd - 1.1], [gap, y2, wd - 1.1], [gap, y2, wd + 0.9], [gap, y2, Kt.z + 1.7], [B.x + 3.9, y2, 16.5], restStand], look: [-1, -0.05, 0.1], turnSeconds: 14 },
    { id: "room", cut: false, walk: [restStand, [B.x + 3.9, y2, 16.5], [gap, y2, Kt.z + 1.7], [gap, y2, wd + 0.9], [gap, y2, wd - 1.1], [B.x - 1.0, y2, wd - 1.1], [(sx2 + balStand[0]) / 2, y2, wd - 1.1], [sx2 + 0.1, y2, wd - 1.1], [sx2, y2, sz + 0.5], [sx2, fh / 2 + y1, sz + 2.8], [(sx + sx2) / 2, fh / 2 + y1, sz + 3.2], [sx, fh / 2 + y1, sz + 2.8], [sx, y1, sz + 0.4], [sx + 0.4, y1, wd - 0.9], [doorU + 0.4, 1.55, rd + 1.2], [doorU, 1.55, rd + 0.1], [doorU, 1.55, rd - 1.0], [doorU + 0.1, 1.55, 4.0], roomStand], look: [0.35, -0.05, -1], turnSeconds: 14 },
    { id: "bath", cut: false, walk: [roomStand, [doorU + 0.2, 1.55, 3.9], [doorU + 0.2, 1.55, 5.05], [bx0 - 0.05, 1.5, 5.05], bathStand], look: [1, -0.08, 0.3], turnSeconds: 11 },
    { id: "dusk", cut: true, orbit: { centre: [mx + 4, 3, cz], radius: 70, height: 30, from: 1.2, sweep: Math.PI * 1.1, seconds: 14 } },
  ];
}

// ---------------------------------------------------------------------------------------------------------------------
// The garden between the hotel and the hall: where the walkways are, and where trees, palms and shrubs may stand. No tree stands on a path.
// ---------------------------------------------------------------------------------------------------------------------
export interface GardenPlan { paths: Rect[]; palms: [number, number][]; trees: [number, number][]; shrubs: [number, number][]; centreX: number }
const distToRect = (x: number, z: number, r: Rect) => Math.hypot(Math.max(r.x - x, 0, x - (r.x + r.w)), Math.max(r.z - z, 0, z - (r.z + r.d)));
export function gardenPlan(H: HaciendaLayout, dims: HotelDims): GardenPlan {
  const G = H.garden, cz = H.hall.cz, pw = dims.promenade_width_m, D = H.site.d, gx0 = G.x, gx1 = G.x + G.w, px0 = gx0 + 3, px1 = gx1 - 3, cx = gx0 + G.w / 2;
  const paths: Rect[] = [
    { x: gx0, z: cz - pw / 2, w: G.w, d: pw },                                                                    // the promenade, with the covered walk over it
    { x: gx0, z: cz - 8.9, w: 3, d: 17.8 }, { x: px1, z: cz - 8.9, w: 3, d: 17.8 },                               // the plazas at both ends
    { x: gx0, z: cz - 8.9, w: G.w, d: 1.3 }, { x: gx0, z: cz + 7.6, w: G.w, d: 1.3 },                             // the walkways along the outer edge of the pools
    { x: px0 + 6 - 0.8, z: 2.6, w: 1.6, d: cz - 8.9 - 2.6 }, { x: px0 + 6 - 0.8, z: cz + 8.9, w: 1.6, d: D - 2.6 - cz - 8.9 },
    { x: px1 - 6 - 0.8, z: 2.6, w: 1.6, d: cz - 8.9 - 2.6 }, { x: px1 - 6 - 0.8, z: cz + 8.9, w: 1.6, d: D - 2.6 - cz - 8.9 },   // paths across the lawns
    { x: cx - 0.9, z: cz + 8.9, w: 1.8, d: D - cz - 8.9 + 1.2 },                                                  // the path from the arrival court, over the south bed
  ];
  const clear = (x: number, z: number, m: number) => paths.every((p) => distToRect(x, z, p) >= m);
  const palms: [number, number][] = [];
  for (let x = px0 + 1.5; x < px1; x += 4.5) for (const side of [-1, 1]) if (clear(x, cz + side * 10.6, 1.5)) palms.push([x, cz + side * 10.6]);
  const trees: [number, number][] = [];
  for (const dx of [4.5, 12.75, 20.25, 28.5]) for (const [z, j] of [[5.8, 0], [D - 5.8, 0.8]] as const) { const x = gx0 + dx + j; if (clear(x, z, 1.6)) trees.push([x, z]); }
  const shrubs: [number, number][] = [];
  for (let x = gx0 + 1.6; x < gx1 - 1; x += 3.2) for (const z of [1.7, D - 1.7]) if (clear(x, z, 1.0)) shrubs.push([x, z]);
  return { paths, palms, trees, shrubs, centreX: cx };
}
