/**
 * Plan layout of the single-storey courtyard hotel on the site, next to the meeting hall.
 * Pure functions, metres. Plan axes: x east, z south (the same as the 3D world used for the hall). All sizes come from content/models/hotel.json.
 *
 * Arrangement: the meeting hall stands at the east end of the site with its entrance (west) facing the hotel.
 * The hotel fills the rectangle west of the hall: guest wings along the north and south edges (and optionally the west edge),
 * a block with reception, restaurant and kitchen on the side facing the hall, and the courtyard with the pool in the middle.
 * Every room opens onto a shaded gallery facing the courtyard, and its back (bathroom) is against the edge of the site.
 */
export interface HotelDims { room_width_m: number; room_depth_m: number; gallery_depth_m: number; compact_room_width_m: number; courtyard_min_width_m: number; courtyard_min_depth_m: number; block_depth_m: number; plaza_m: number; hall_edge_gap_m: number; wing_gap_m: number; hall_clearance_m: number }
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
