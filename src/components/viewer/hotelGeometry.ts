// Procedural concept model of the two-storey courtyard hotel (a hacienda). All sizes come from content/models/hotel.json and the layout code.
// World axes are the same as the plan: x east, y up, z south. The meeting hall (built by buildHall) is placed at the hall's own centre.
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { applyWorldUV } from "./earthMaterial";
import { buildPalm, buildTree, mergeTree, rng, type PalmGeo, type TreeGeo } from "./treeGeometry";
import type { HaciendaLayout, HotelDims, Rect } from "../../lib/hotelLayout";
import { bathroomShaft, railGaps, showcaseRoom } from "../../lib/hotelLayout";

type R = [number, number];
type Wing = "n" | "s" | "w";

const box = (x: R, y: R, z: R) => {
  const g = new THREE.BoxGeometry(Math.max(0.001, x[1] - x[0]), Math.max(0.001, y[1] - y[0]), Math.max(0.001, z[1] - z[0]));
  g.translate((x[0] + x[1]) / 2, (y[0] + y[1]) / 2, (z[0] + z[1]) / 2);
  return g;
};
const merge = (list: THREE.BufferGeometry[]) => {
  if (!list.length) return new THREE.BufferGeometry();
  const flat = list.map((g) => {
    const f = g.index ? g.toNonIndexed() : g;
    for (const k of Object.keys(f.attributes)) if (!["position", "normal", "uv"].includes(k)) f.deleteAttribute(k);
    if (!f.attributes.uv) f.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(f.attributes.position!.count * 2), 2));
    return f;
  });
  return mergeGeometries(flat, false)!;
};

/** A prism with a four-sided cross-section (v, y) running from u0 to u1, laid out for a wing. Flat shaded. */
function prism(map: (u: number, v: number, y: number) => THREE.Vector3, poly: [number, number][], u0: number, u1: number): THREE.BufferGeometry {
  const a = poly.map(([v, y]) => map(u0, v, y)), b = poly.map(([v, y]) => map(u1, v, y));
  const tris: THREE.Vector3[] = [];
  const quad = (p: THREE.Vector3, q: THREE.Vector3, r: THREE.Vector3, s: THREE.Vector3) => tris.push(p, q, r, p, r, s);
  tris.push(a[0]!, a[1]!, a[2]!, a[0]!, a[2]!, a[3]!, b[0]!, b[2]!, b[1]!, b[0]!, b[3]!, b[2]!);
  for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; quad(a[i]!, b[i]!, b[j]!, a[j]!); }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(tris.flatMap((p) => [p.x, p.y, p.z]), 3));
  g.computeVertexNormals();
  g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(tris.length * 2), 2));
  return g;
}

/** One bay of an arcade: a wall with a round-headed opening, centred on x = 0, standing on y = 0, thin along z. */
function arch(bay: number, h: number, thick: number, openW: number, spring: number): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(-bay / 2, 0); s.lineTo(bay / 2, 0); s.lineTo(bay / 2, h); s.lineTo(-bay / 2, h); s.lineTo(-bay / 2, 0);
  const r = openW / 2, hole = new THREE.Path();
  hole.moveTo(-r, 0); hole.lineTo(-r, spring); hole.absarc(0, spring, r, Math.PI, 0, true); hole.lineTo(r, 0); hole.lineTo(-r, 0);
  s.holes.push(hole);
  const g = new THREE.ExtrudeGeometry(s, { depth: thick, bevelEnabled: false, curveSegments: 14 });
  g.translate(0, 0, -thick / 2);
  return g;
}

export interface HotelParts {
  earth: THREE.BufferGeometry; plaster: THREE.BufferGeometry; timber: THREE.BufferGeometry; timberDark: THREE.BufferGeometry; tile: THREE.BufferGeometry;
  stone: THREE.BufferGeometry; stoneDark: THREE.BufferGeometry; deck: THREE.BufferGeometry; tadelakt: THREE.BufferGeometry; water: THREE.BufferGeometry; poolTile: THREE.BufferGeometry;
  glass: THREE.BufferGeometry; mirror: THREE.BufferGeometry; tv: THREE.BufferGeometry; curtain: THREE.BufferGeometry; brass: THREE.BufferGeometry; steel: THREE.BufferGeometry;
  linen: THREE.BufferGeometry; fabric: THREE.BufferGeometry; sofa: THREE.BufferGeometry; cushion: THREE.BufferGeometry; rug: THREE.BufferGeometry; leaf: THREE.BufferGeometry;
  trunk: THREE.BufferGeometry; foliage: THREE.BufferGeometry; glow: THREE.BufferGeometry; boundary: THREE.BufferGeometry;
  bark: THREE.BufferGeometry; leaves: THREE.BufferGeometry; core: THREE.BufferGeometry; fronds: THREE.BufferGeometry;
  grass: THREE.BufferGeometry; soil: THREE.BufferGeometry; flowerA: THREE.BufferGeometry; flowerB: THREE.BufferGeometry; flowerC: THREE.BufferGeometry;
  /** Warm light points: the courtyard, the guest room, its bathroom, the lobby, the kitchen, the restaurant. */
  courtLights: [number, number, number][]; roomLights: [number, number, number][];
  height: number;
}

export function buildHotel(H: HaciendaLayout, dims: HotelDims, tile: number): HotelParts {
  const D = H.site.d, fh = dims.floor_height_m, rd = dims.room_depth_m, wd = H.wingDepth, slab = dims.slab_m, back = dims.back_wall_m;
  const front = 0.25, H2 = 2 * fh, yOut = H2 + 0.9, yIn = H2 + 0.25, wall = fh - slab;
  const L: Record<string, THREE.BufferGeometry[]> = {};
  const add = (k: string, g: THREE.BufferGeometry) => { (L[k] ??= []).push(g); };
  const bx = (k: string, x: R, y: R, z: R) => add(k, box(x, y, z));
  const mapFor = (wing: Wing) => (u: number, v: number, y: number) => wing === "n" ? new THREE.Vector3(u, y, v) : wing === "s" ? new THREE.Vector3(u, y, D - v) : new THREE.Vector3(v, y, u);
  /** A box in wing coordinates: u along the wing, v from the outside wall towards the courtyard. */
  const wb = (wing: Wing, k: string, u0: number, u1: number, v0: number, v1: number, y0: number, y1: number) => {
    if (wing === "n") bx(k, [u0, u1], [y0, y1], [v0, v1]);
    else if (wing === "s") bx(k, [u0, u1], [y0, y1], [D - v1, D - v0]);
    else bx(k, [v0, v1], [y0, y1], [u0, u1]);
  };
  const wings: [Wing, Rect[]][] = [["n", H.north], ["s", H.south], ["w", H.west]];
  const uOf = (wing: Wing, r: Rect): R => (wing === "w" ? [r.z, r.z + r.d] : [r.x, r.x + r.w]);
  const show = showcaseRoom(H);
  const gaps = railGaps(H, dims);
  const gapsOf = (wing: Wing): [number, number][] => (wing === "n" ? gaps.n : wing === "s" ? gaps.s : []);
  const inGap = (wing: Wing, u: number) => gapsOf(wing).some(([a, b]) => u > a - 0.05 && u < b + 0.05);
  const segs = (wing: Wing, u0: number, u1: number): [number, number][] => {
    let out: [number, number][] = [[u0, u1]];
    for (const [a, b] of gapsOf(wing)) { const next: [number, number][] = []; for (const [x, y] of out) { if (b <= x || a >= y) next.push([x, y]); else { if (a - x > 0.02) next.push([x, a]); if (y - b > 0.02) next.push([b, y]); } } out = next; }
    return out;
  };

  for (const [wing, rooms] of wings) {
    if (!rooms.length) continue;
    const [uStart] = uOf(wing, rooms[0]!), [, uEnd] = uOf(wing, rooms[rooms.length - 1]!);
    rooms.forEach((r, i) => {
      const [u0, u1] = uOf(wing, r), rw = u1 - u0, uc = (u0 + u1) / 2;
      const wl = uc - dims.window_width_m / 2, wr = uc + dims.window_width_m / 2;
      for (let f = 0; f < 2; f++) {
        const y0 = f * fh, top = (f + 1) * fh - slab;
        // outer wall of rammed earth with one large window; the window looks out over the grounds, never at the courtyard
        wb(wing, "earth", u0, wl, 0, back, y0, top); wb(wing, "earth", wr, u1, 0, back, y0, top);
        wb(wing, "earth", wl, wr, 0, back, y0, y0 + 0.35); wb(wing, "earth", wl, wr, 0, back, y0 + 2.75, top);
        wb(wing, "glass", wl, wr, 0.2, 0.23, y0 + 0.35, y0 + 2.75);
        for (const y of [y0 + 0.33, y0 + 2.72]) wb(wing, "timber", wl - 0.03, wr + 0.03, 0.16, 0.3, y, y + 0.06);
        for (const u of [wl, uc, wr]) wb(wing, "timber", u - 0.03, u + 0.03, 0.16, 0.3, y0 + 0.35, y0 + 2.75);
        wb(wing, "earth", u0 - 0.15, u0 + 0.15, back, rd, y0, top);                                // party wall
        if (i === rooms.length - 1) wb(wing, "earth", u1 - 0.15, u1 + 0.15, back, rd, y0, top);
        // front wall under the gallery: a door only. No window looks onto the courtyard or the pool.
        const dA = u0 + 0.12 * rw, dB = dA + 1.0;
        wb(wing, "plaster", u0, dA, rd, rd + front, y0, top);
        wb(wing, "plaster", dA, dB, rd, rd + front, y0 + 2.2, top);
        wb(wing, "plaster", dB, u1, rd, rd + front, y0, top);
        wb(wing, "leaf", dA + 0.03, dB - 0.03, rd + 0.02, rd + 0.08, y0, y0 + 2.2);
        wb(wing, "brass", dB - 0.15, dB - 0.12, rd + 0.08, rd + 0.11, y0 + 1.0, y0 + 1.2);
      }
      wb(wing, "earth", u0, u1, 0, back, fh - slab, fh); wb(wing, "earth", u0, u1, 0, back, H2 - slab, H2 + 0.55);
      wb(wing, "stone", u0, u1, rd, wd, -0.2, 0);                                                     // paving of the ground gallery
      wb(wing, "timber", u0, u1, 0, wd, fh - slab, fh);                                               // first-floor slab, also the balcony floor
      wb(wing, "timber", u0, u1, 0, wd, H2 - slab, H2);                                               // first-floor ceiling, also the balcony soffit
      // ground-floor arcade
      const openW = Math.min(rw - 0.9, 3.2), g = arch(rw, fh - slab, 0.45, openW, 1.55);
      const pos = wing === "n" ? [uc, wd - 0.25] : wing === "s" ? [uc, D - (wd - 0.25)] : [wd - 0.25, uc];
      g.rotateY(wing === "n" ? 0 : wing === "s" ? Math.PI : Math.PI / 2); g.translate(pos[0]!, 0, pos[1]!);
      add("earth", g);
      // first-floor balcony: posts and rails
      if (!inGap(wing, u0)) wb(wing, "timber", u0 - 0.09, u0 + 0.09, wd - 0.3, wd - 0.12, fh, H2 + 0.3);
      if (i === rooms.length - 1 && !inGap(wing, u1)) wb(wing, "timber", u1 - 0.09, u1 + 0.09, wd - 0.3, wd - 0.12, fh, H2 + 0.3);
      for (const [a, b] of segs(wing, u0, u1)) for (const y of [fh + 0.95, fh + 0.5]) wb(wing, "timber", a, b, wd - 0.25, wd - 0.17, y, y + 0.06);     // balcony rail, with gaps where the stairs arrive and where the restaurant terrace joins
      for (let k = 1; k < 6; k++) { const u = u0 + (rw * k) / 6; if (!inGap(wing, u)) wb(wing, "timber", u - 0.015, u + 0.015, wd - 0.23, wd - 0.19, fh, fh + 0.95); }
      // bathroom shaft: one vertical shaft in the corner of the bathroom serves the bathroom below and the one above, and ends in a chimney with a cap on the roof
      const sh = bathroomShaft(u1, dims), roofTop = yOut + (yIn - yOut) * ((sh.v[0] + 0.15 + 0.3) / (wd + 1.0));
      wb(wing, "plaster", sh.u[0], sh.u[1], sh.v[0], sh.v[1], 0, H2);
      wb(wing, "earth", sh.u[0], sh.u[1], sh.v[0], sh.v[1], H2, roofTop + 0.75);
      wb(wing, "tile", sh.u[0] - 0.06, sh.u[1] + 0.06, sh.v[0] - 0.06, sh.v[1] + 0.06, roofTop + 0.75, roofTop + 0.82);
      wb(wing, "timberDark", sh.u[0] + 0.03, sh.u[1] - 0.03, sh.v[0] + 0.03, sh.v[1] - 0.03, roofTop + 0.55, roofTop + 0.75);
    });
    // roof of the wing: tiles sloping down towards the courtyard, with a deep eave over the balcony
    const roofPoly: [number, number][] = [[-0.3, yOut], [wd + 0.7, yIn], [wd + 0.7, yIn - 0.16], [-0.3, yOut - 0.16]];
    const ends: R = wing === "w" ? [uStart + 0.7, uEnd - 0.7] : [uStart - 0.3, uEnd + 0.3];
    add("tile", prism(mapFor(wing), roofPoly, ends[0], ends[1]));
    add("timberDark", prism(mapFor(wing), [[wd + 0.64, yIn - 0.02], [wd + 0.7, yIn], [wd + 0.7, yIn - 0.3], [wd + 0.64, yIn - 0.3]], ends[0], ends[1]));   // fascia board
    if (wing !== "w") {
      wb(wing, "earth", uStart, uStart + back, back, wd, 0, H2 + 0.55);
      wb(wing, "earth", uEnd - back, uEnd, back, wd, 0, H2 + 0.55);
    }
  }
  // ---- stone floor of the courtyard around the pool, and the deck
  const c = H.courtyard, P = H.pool, K = H.deck;
  const slabs: [R, R][] = [[[c.x, c.x + c.w], [c.z, K.z]], [[c.x, c.x + c.w], [K.z + K.d, c.z + c.d]], [[c.x, K.x], [K.z, K.z + K.d]], [[K.x + K.w, c.x + c.w], [K.z, K.z + K.d]]];
  for (const [x, z] of slabs) bx("stone", x, [-0.2, 0], z);
  const deckBars: [R, R][] = [[[K.x, K.x + K.w], [K.z, P.z]], [[K.x, K.x + K.w], [P.z + P.d, K.z + K.d]], [[K.x, P.x], [P.z, P.z + P.d]], [[P.x + P.w, K.x + K.w], [P.z, P.z + P.d]]];
  for (const [x, z] of deckBars) bx("deck", x, [0, 0.05], z);
  const cop = 0.3;
  for (const [x, z] of [[[P.x - cop, P.x + P.w + cop], [P.z - cop, P.z]], [[P.x - cop, P.x + P.w + cop], [P.z + P.d, P.z + P.d + cop]], [[P.x - cop, P.x], [P.z, P.z + P.d]], [[P.x + P.w, P.x + P.w + cop], [P.z, P.z + P.d]]] as [R, R][]) bx("stone", x, [0.05, 0.12], z);
  bx("poolTile", [P.x, P.x + P.w], [-1.35, -1.3], [P.z, P.z + P.d]);
  for (const [x, z] of [[[P.x - 0.1, P.x], [P.z, P.z + P.d]], [[P.x + P.w, P.x + P.w + 0.1], [P.z, P.z + P.d]], [[P.x, P.x + P.w], [P.z - 0.1, P.z]], [[P.x, P.x + P.w], [P.z + P.d, P.z + P.d + 0.1]]] as [R, R][]) bx("poolTile", x, [-1.35, -0.2], z);
  bx("water", [P.x, P.x + P.w], [-0.14, -0.12], [P.z, P.z + P.d]);

  // =====================================================================================================================
  // The public block. Ground floor: lift and service in the north, then the kitchen, then the lobby with the entrance.
  // First floor: the restaurant, a roofed terrace that is open on the pool side and on the hall side.
  // =====================================================================================================================
  const B = H.block, E = B.x + B.w, cz = H.hall.cz, Lf = H.lift, Kt = H.kitchen, Lb = H.lobby, Sv = H.service;
  bx("stone", [B.x, E], [-0.2, 0], [B.z, B.z + B.d]);                                                        // floor
  bx("stone", [B.x - 0.05, E], [fh - slab, fh], [B.z, B.z + B.d]);                                           // restaurant floor (slab)
  bx("plaster", [B.x, E - 0.4], [wall - 0.04, wall], [B.z + 0.3, B.z + B.d - 0.3]);                          // ceiling under the restaurant
  bx("earth", [B.x, E], [0, wall], [B.z, B.z + 0.3]);                                                        // north wall
  bx("earth", [B.x, E], [0, wall], [B.z + B.d - 0.3, B.z + B.d]);                                            // south wall
  const eg = 1.6;                                                                                            // east wall with the entrance opening
  bx("earth", [E - 0.4, E], [0, wall], [B.z + 0.3, cz - eg]); bx("earth", [E - 0.4, E], [0, wall], [cz + eg, B.z + B.d - 0.3]); bx("earth", [E - 0.4, E], [2.9, wall], [cz - eg, cz + eg]);
  bx("glass", [E - 0.25, E - 0.2], [0, 2.9], [cz - eg, cz + eg]);
  for (const z of [cz - eg, cz - eg / 2, cz, cz + eg / 2, cz + eg]) bx("timber", [E - 0.28, E - 0.17], [0, 2.9], [z - 0.04, z + 0.04]);
  bx("timber", [E - 0.28, E - 0.17], [2.85, 2.93], [cz - eg, cz + eg]);
  bx("timber", [E, E + 2.2], [3.0, 3.12], [cz - 2.0, cz + 2.0]);                                             // canopy
  for (const z of [cz - 1.9, cz + 1.9]) bx("timber", [E + 2.05, E + 2.15], [0, 3.0], [z - 0.06, z + 0.06]);
  // west wall towards the courtyard: solid at the lift, service and kitchen; glass at the lobby
  bx("plaster", [B.x, B.x + 0.25], [0, wall], [Kt.z, Kt.z + Kt.d - 1.4]); bx("plaster", [B.x, B.x + 0.25], [0, wall], [Kt.z + Kt.d - 0.3, Kt.z + Kt.d]); bx("plaster", [B.x, B.x + 0.25], [2.2, wall], [Kt.z + Kt.d - 1.4, Kt.z + Kt.d - 0.3]);
  bx("leaf", [B.x + 0.02, B.x + 0.08], [0, 2.2], [Kt.z + Kt.d - 1.37, Kt.z + Kt.d - 0.33]);                  // kitchen service door onto the courtyard
  bx("glass", [B.x, B.x + 0.05], [0, wall - 0.05], [Lb.z, Lb.z + Lb.d - 0.3]);
  for (let z = Lb.z; z <= Lb.z + Lb.d - 0.3 + 1e-6; z += 2.0) bx("timber", [B.x - 0.03, B.x + 0.1], [0, wall], [z - 0.04, z + 0.04]);
  bx("timber", [B.x - 0.03, B.x + 0.1], [wall - 0.1, wall], [Lb.z, Lb.z + Lb.d - 0.3]);
  for (const z of [Lb.z + 6.15, Lb.z + 7.85]) bx("brass", [B.x - 0.07, B.x - 0.04], [0.9, 1.5], [z - 0.02, z + 0.02]);   // pull handles: the bay between these mullions is the glass door to the courtyard
  bx("brass", [B.x - 0.05, B.x + 0.0], [0.0, 0.03], [Lb.z + 6.0, Lb.z + 8.0]);
  // partitions inside: service | kitchen | lobby, with a staff door from the lobby into the kitchen
  bx("plaster", [Sv.x, E - 0.4], [0, wall], [Kt.z - 0.1, Kt.z + 0.1]);
  const kd0 = Kt.x + 0.5, kd1 = Kt.x + 1.6;
  bx("plaster", [Kt.x, kd0], [0, wall], [Lb.z - 0.1, Lb.z + 0.1]); bx("plaster", [kd0, kd1], [2.2, wall], [Lb.z - 0.1, Lb.z + 0.1]); bx("plaster", [kd1, E - 0.4], [0, wall], [Lb.z - 0.1, Lb.z + 0.1]);
  bx("leaf", [kd0 + 0.03, kd1 - 0.03], [0, 2.2], [Lb.z - 0.05, Lb.z + 0.05]);
  // ---- lift: a shaft of rammed earth, with a door on the courtyard side (ground) and one on the restaurant terrace (first floor)
  const lx1 = Lf.x + Lf.w, lz1 = Lf.z + Lf.d, top = fh + 3.1;
  bx("earth", [Lf.x, lx1], [0, top], [Lf.z, lz1]);
  bx("timberDark", [Lf.x - 0.15, lx1 + 0.15], [top, top + 0.15], [Lf.z - 0.15, lz1 + 0.15]);
  bx("brass", [Lf.x - 0.05, Lf.x + 0.01], [0, 2.2], [Lf.z + 0.7, Lf.z + 1.7]);
  bx("brass", [Lf.x + 0.7, Lf.x + 1.7], [fh, fh + 2.2], [lz1 - 0.01, lz1 + 0.05]);
  bx("glow", [Lf.x - 0.06, Lf.x - 0.03], [1.2, 1.35], [Lf.z + 1.8, Lf.z + 1.9]); bx("glow", [Lf.x + 1.8, Lf.x + 1.9], [fh + 1.2, fh + 1.35], [lz1 + 0.03, lz1 + 0.06]);

  // ---- helper: oriented furniture. Local axes: a runs towards the front of the piece, b along its length. facing: E, W, N or S.
  type Face = "E" | "W" | "N" | "S";
  const place = (cx0: number, cz0: number, face: Face) => (k: string, a0: number, a1: number, b0: number, b1: number, y0: number, y1: number) => {
    const pt = (a: number, b: number): [number, number] => face === "E" ? [cx0 + a, cz0 + b] : face === "W" ? [cx0 - a, cz0 - b] : face === "N" ? [cx0 + b, cz0 - a] : [cx0 - b, cz0 + a];
    const p = pt(a0, b0), q = pt(a1, b1);
    bx(k, [Math.min(p[0], q[0]), Math.max(p[0], q[0])], [y0, y1], [Math.min(p[1], q[1]), Math.max(p[1], q[1])]);
  };
  const sofa = (cx0: number, cz0: number, face: Face, len: number, mat = "sofa") => {
    const p = place(cx0, cz0, face), h = len / 2;
    p(mat, -0.45, 0.35, -h, h, 0.12, 0.4);                              // seat base
    p(mat, -0.45, -0.25, -h, h, 0.4, 0.9);                              // back
    p(mat, -0.45, 0.35, -h, -h + 0.18, 0.4, 0.62); p(mat, -0.45, 0.35, h - 0.18, h, 0.4, 0.62);   // arms
    p("cushion", -0.22, 0.32, -h + 0.2, h - 0.2, 0.4, 0.52);            // seat cushions
    for (const s of [-1, 1]) p("brass", 0.25, 0.3, s * (h - 0.15), s * (h - 0.15) + 0.04, 0, 0.12);
    p("cushion", -0.25, -0.1, -h + 0.25, -h + 0.7, 0.52, 0.82); p("cushion", -0.25, -0.1, h - 0.7, h - 0.25, 0.52, 0.82);
  };
  const pot = (x: number, z: number, h: number, r: number, y0 = 0, k = "foliage") => {
    add("stone", new THREE.CylinderGeometry(0.22, 0.17, 0.4, 14).translate(x, y0 + 0.2, z));
    add("trunk", new THREE.CylinderGeometry(0.03, 0.04, h * 0.55, 6).translate(x, y0 + 0.4 + h * 0.27, z));
    const f = new THREE.IcosahedronGeometry(r, 1); f.scale(1, 1.4, 1); f.translate(x, y0 + 0.4 + h * 0.7, z); add(k, f);
  };

  // ---- lobby: front desk in polished stone, timber slat feature wall, waiting lounge with sofas
  const lx0 = Lb.x + 0.1, lx1b = E - 0.5, lzN = Lb.z + 0.1, lzS = Lb.z + Lb.d - 0.4;
  bx("stoneDark", [lx0, lx1b], [0, 0.03], [lzN, lzS]);                                                       // dark inlay border of the polished floor
  bx("stone", [lx0 + 0.1, lx1b - 0.1], [0.03, 0.035], [lzN + 0.1, lzS - 0.1]);
  const dx0 = Lb.x + 2.4, dx1 = Lb.x + 6.4, dz0 = Lb.z + 0.55;
  bx("stone", [dx0, dx1], [0, 1.05], [dz0, dz0 + 0.8]);                                                       // front desk
  bx("stoneDark", [dx0 - 0.08, dx1 + 0.08], [1.05, 1.12], [dz0 - 0.05, dz0 + 0.95]);                          // darker top, with overhang
  bx("stone", [dx0, dx0 + 0.8], [0, 1.05], [dz0 + 0.8, dz0 + 1.7]);                                          // return
  bx("stoneDark", [dx0 - 0.08, dx0 + 0.88], [1.05, 1.12], [dz0 + 0.8, dz0 + 1.75]);
  bx("brass", [dx0 + 0.1, dx1 - 0.1], [0.55, 0.6], [dz0 + 0.8, dz0 + 0.83]);                                  // brass inlay line
  bx("glow", [dx0 + 0.1, dx1 - 0.1], [0.06, 0.1], [dz0 + 0.8, dz0 + 0.83]);                                   // soft light at the foot
  for (const x of [dx0 + 1.0, dx0 + 2.6]) { bx("tv", [x, x + 0.45], [1.12, 1.5], [dz0 + 0.3, dz0 + 0.34]); bx("steel", [x + 0.2, x + 0.25], [1.12, 1.2], [dz0 + 0.3, dz0 + 0.4]); }   // screens
  for (let x = dx0 - 0.2; x <= dx1 + 0.4; x += 0.2) bx("timber", [x, x + 0.1], [0.15, 2.9], [Lb.z + 0.1, Lb.z + 0.2]);   // slat wall behind the desk
  bx("brass", [dx0 + 0.9, dx1 - 0.9], [2.2, 2.45], [Lb.z + 0.2, Lb.z + 0.24]);                                // sign plate
  for (const x of [dx0 + 0.8, dx0 + 2.0, dx0 + 3.2]) { bx("brass", [x - 0.005, x + 0.005], [1.9, 3.0], [dz0 + 0.4, dz0 + 0.41]); add("glow", new THREE.SphereGeometry(0.13, 14, 10).translate(x, 1.85, dz0 + 0.4)); }   // pendants
  // lounge on a rug: two sofas facing each other, a stone coffee table, armchairs, side tables, lamps, plants
  const lcx = Lb.x + 3.4, lcz = Lb.z + 10.2;
  bx("rug", [lcx - 2.6, lcx + 2.6], [0.035, 0.05], [lcz - 2.2, lcz + 2.2]);
  bx("brass", [lcx - 2.6, lcx + 2.6], [0.05, 0.055], [lcz - 2.2, lcz - 2.17]); bx("brass", [lcx - 2.6, lcx + 2.6], [0.05, 0.055], [lcz + 2.17, lcz + 2.2]);
  sofa(lcx - 1.9, lcz, "E", 2.4); sofa(lcx + 1.9, lcz, "W", 2.4);
  bx("stone", [lcx - 0.7, lcx + 0.7], [0.3, 0.36], [lcz - 0.5, lcz + 0.5]); bx("brass", [lcx - 0.62, lcx - 0.58], [0, 0.3], [lcz - 0.42, lcz - 0.38]); bx("brass", [lcx + 0.58, lcx + 0.62], [0, 0.3], [lcz + 0.38, lcz + 0.42]);
  bx("brass", [lcx - 0.62, lcx - 0.58], [0, 0.3], [lcz + 0.38, lcz + 0.42]); bx("brass", [lcx + 0.58, lcx + 0.62], [0, 0.3], [lcz - 0.42, lcz - 0.38]);
  add("brass", new THREE.CylinderGeometry(0.1, 0.1, 0.1, 14).translate(lcx, 0.41, lcz));
  const arm = (x: number, z: number, f: Face) => { const p = place(x, z, f); p("fabric", -0.4, 0.4, -0.4, 0.4, 0.12, 0.42); p("fabric", -0.4, -0.22, -0.4, 0.4, 0.42, 0.88); p("cushion", -0.2, 0.38, -0.34, 0.34, 0.42, 0.52); };
  arm(lcx - 0.6, lcz + 2.0, "N"); arm(lcx + 0.6, lcz + 2.0, "N");
  for (const [x, z] of [[lcx - 1.9, lcz - 1.7], [lcx + 1.9, lcz + 1.7]] as const) { add("stone", new THREE.CylinderGeometry(0.22, 0.22, 0.5, 18).translate(x, 0.25, z)); add("brass", new THREE.CylinderGeometry(0.012, 0.012, 0.9, 6).translate(x, 0.95, z)); add("glow", new THREE.SphereGeometry(0.16, 14, 10).translate(x, 1.45, z)); }
  pot(lx1b - 0.5, lzS - 0.5, 1.9, 0.55); pot(lx0 + 0.5, lzS - 0.5, 1.6, 0.5); pot(lx1b - 0.5, cz + 2.4, 1.5, 0.45); pot(lx0 + 0.5, Lb.z + 1.0, 1.7, 0.5);
  for (const [x, z] of [[lcx - 1.2, lcz - 1.2], [lcx + 1.2, lcz + 1.2], [lcx + 1.2, lcz - 1.2], [lcx - 1.2, lcz + 1.2]] as const) { bx("brass", [x - 0.006, x + 0.006], [2.0, 3.1], [z - 0.006, z + 0.006]); add("glow", new THREE.SphereGeometry(0.12, 14, 10).translate(x, 1.95, z)); }

  // ---- kitchen: cold room, cooking island under an extract hood, wall ovens, sinks, prep tables, pass shelf
  const kx0 = Kt.x + 0.3, kx1 = E - 0.45, kz0 = Kt.z + 0.2, kz1 = Kt.z + Kt.d - 0.2;
  bx("stoneDark", [kx0, kx1], [0, 0.03], [kz0, kz1]);
  bx("steel", [kx1 - 2.0, kx1], [0, 2.3], [kz0, kz0 + 2.4]); bx("brass", [kx1 - 2.0 - 0.02, kx1 - 2.0], [1.0, 1.05], [kz0 + 0.3, kz0 + 1.2]);   // cold room
  const ix0 = kx0 + 2.0, ix1 = ix0 + 2.6, iz0 = kz0 + 2.9, iz1 = iz0 + 1.3;
  bx("steel", [ix0, ix1], [0, 0.9], [iz0, iz1]); bx("steel", [ix0 - 0.03, ix1 + 0.03], [0.9, 0.95], [iz0 - 0.03, iz1 + 0.03]);                        // cooking island
  for (let k = 0; k < 4; k++) add("stoneDark", new THREE.CylinderGeometry(0.14, 0.14, 0.03, 14).translate(ix0 + 0.4 + k * 0.58, 0.965, iz0 + 0.65));
  bx("steel", [ix0, ix1], [2.1, 2.55], [iz0 + 0.05, iz1 - 0.05]); bx("steel", [ix0 + 0.9, ix1 - 0.9], [2.55, 3.1], [iz0 + 0.4, iz1 - 0.4]);            // hood and duct
  bx("glow", [ix0 + 0.2, ix1 - 0.2], [2.08, 2.1], [iz0 + 0.2, iz1 - 0.2]);
  bx("steel", [kx0, kx0 + 0.7], [0, 0.9], [kz0, kz1 - 1.6]); bx("steel", [kx0 - 0.0, kx0 + 0.72], [0.9, 0.94], [kz0, kz1 - 1.6]);                       // west counter with ovens
  for (const z of [kz0 + 0.5, kz0 + 1.8, kz0 + 3.1]) { bx("stoneDark", [kx0 + 0.7, kx0 + 0.73], [0.15, 0.75], [z, z + 1.0]); bx("brass", [kx0 + 0.73, kx0 + 0.76], [0.7, 0.74], [z + 0.1, z + 0.9]); }
  bx("steel", [kx0, kx0 + 0.35], [1.4, 1.5], [kz0 + 0.2, kz1 - 1.8]); bx("steel", [kx0, kx0 + 0.35], [1.9, 1.95], [kz0 + 0.2, kz1 - 1.8]);          // shelves
  bx("steel", [kx1 - 0.7, kx1], [0, 0.9], [iz0 - 0.2, kz1]); bx("steel", [kx1 - 0.72, kx1], [0.9, 0.94], [iz0 - 0.2, kz1]);                           // sink run
  for (const z of [iz0 + 0.5, iz0 + 1.5]) { bx("stoneDark", [kx1 - 0.55, kx1 - 0.15], [0.9, 0.95], [z, z + 0.7]); add("brass", new THREE.CylinderGeometry(0.02, 0.02, 0.45, 6).translate(kx1 - 0.25, 1.15, z + 0.35)); }
  bx("steel", [kx0 + 2.0, kx0 + 4.4], [0, 0.9], [kz1 - 1.1, kz1 - 0.5]); bx("steel", [kx0 + 2.0, kx0 + 4.4], [0.35, 0.38], [kz1 - 1.1, kz1 - 0.5]);   // prep table
  bx("steel", [kx0 + 1.1, kx0 + 1.8], [1.05, 1.1], [Lb.z - 0.5, Lb.z - 0.2]);                                                                          // pass shelf
  for (const x of [kx0 + 3.0, kx0 + 5.0]) bx("glow", [x, x + 0.8], [wall - 0.05, wall - 0.03], [Kt.z + 1.5, Kt.z + 5.5]);

  // =====================================================================================================================
  // Restaurant: the terrace over the lobby and kitchen. It has a roof and is open at the pool side and at the hall side.
  // =====================================================================================================================
  const rz0 = H.wingDepth + 0.8, rz1 = D - H.wingDepth - 0.8;
  for (let z = B.z + 0.3; z <= B.z + B.d - 0.3 + 1e-6; z += 1.1) {                                           // low open timber rail on the hall side and on the pool side
    bx("timber", [E - 0.12, E - 0.04], [fh, fh + 1.0], [z - 0.03, z + 0.03]);
    if (z < B.z + Lf.d - 0.1 || z > B.z + Lf.d + 0.1) bx("timber", [B.x - 0.05, B.x + 0.05], [fh, fh + 1.0], [z - 0.03, z + 0.03]);
  }
  bx("timber", [E - 0.14, E - 0.02], [fh + 0.97, fh + 1.05], [B.z + 0.3, B.z + B.d - 0.3]);
  bx("timber", [B.x - 0.06, B.x + 0.06], [fh + 0.97, fh + 1.05], [B.z + Lf.d, B.z + B.d - 0.3]);
  bx("glass", [E - 0.09, E - 0.07], [fh + 0.1, fh + 0.95], [B.z + 0.3, B.z + B.d - 0.3]);                    // clear glass behind the rail on the hall side
  for (const x of [B.x + 0.35, E - 0.35]) for (let z = rz0 + 0.2; z <= rz1 + 1e-6; z += (rz1 - rz0 - 0.4) / 5) bx("timber", [x - 0.1, x + 0.1], [fh, fh + dims.restaurant_roof_clear_m + 0.2], [z - 0.1, z + 0.1]);
  const yLo = fh + dims.restaurant_roof_clear_m + 0.35, yHi = yLo + 0.4;
  add("tile", prism(mapFor("w"), [[B.x - 0.7, yLo], [E + 0.6, yHi], [E + 0.6, yHi - 0.16], [B.x - 0.7, yLo - 0.16]], rz0, rz1));
  add("timberDark", prism(mapFor("w"), [[B.x - 0.76, yLo - 0.02], [B.x - 0.7, yLo], [B.x - 0.7, yLo - 0.3], [B.x - 0.76, yLo - 0.3]], rz0, rz1));
  for (let z = rz0 + 0.3; z <= rz1 - 0.2; z += 2.0) bx("timber", [B.x - 0.4, E + 0.3], [yLo - 0.42, yLo - 0.2], [z - 0.07, z + 0.07]);   // roof beams
  for (const [tx, tz] of [[B.x + 2.2, 14.5], [B.x + 5.6, 14.5], [B.x + 2.2, 18.4], [B.x + 5.6, 18.4], [B.x + 2.2, 22.3], [B.x + 5.6, 22.3], [B.x + 2.2, 26.2], [B.x + 5.6, 26.2]] as const) {
    bx("timber", [tx - 0.04, tx + 0.04], [fh, fh + 0.72], [tz - 0.04, tz + 0.04]);
    add("linen", new THREE.CylinderGeometry(0.55, 0.55, 0.04, 24).translate(tx, fh + 0.74, tz));              // round table with a white cloth
    add("linen", new THREE.CylinderGeometry(0.58, 0.5, 0.2, 24, 1, true).translate(tx, fh + 0.64, tz));
    add("glow", new THREE.SphereGeometry(0.035, 8, 6).translate(tx, fh + 0.82, tz));                           // candle
    const place0 = (cx1: number, cz1: number, f: Face) => { const p = place(cx1, cz1, f); const y = fh; const k0 = "timberDark"; p(k0, -0.21, 0.21, -0.21, 0.21, y + 0.42, y + 0.47); p(k0, -0.21, -0.17, -0.21, 0.21, y + 0.47, y + 0.95); for (const [a, b] of [[-0.19, -0.19], [0.17, -0.19], [-0.19, 0.17], [0.17, 0.17]] as const) p(k0, a, a + 0.03, b, b + 0.03, y, y + 0.42); };
    place0(tx - 0.85, tz, "E"); place0(tx + 0.85, tz, "W"); place0(tx, tz - 0.85, "S"); place0(tx, tz + 0.85, "N");
  }
  for (const [tx, tz] of [[B.x + 3.9, 14.5], [B.x + 3.9, 18.4], [B.x + 3.9, 22.3], [B.x + 3.9, 26.2]] as const) { bx("brass", [tx - 0.005, tx + 0.005], [fh + 2.3, yLo - 0.2], [tz - 0.005, tz + 0.005]); add("glow", new THREE.SphereGeometry(0.12, 12, 8).translate(tx, fh + 2.25, tz)); }
  bx("stone", [B.x + 1.2, B.x + 6.6], [fh, fh + 1.05], [29.4, 30.1]); bx("stoneDark", [B.x + 1.1, B.x + 6.7], [fh + 1.05, fh + 1.1], [29.35, 30.2]);   // serving counter
  bx("timber", [B.x + 1.2, B.x + 6.6], [fh + 1.4, fh + 1.45], [30.45, 30.75]); bx("timber", [B.x + 1.2, B.x + 6.6], [fh + 1.9, fh + 1.95], [30.45, 30.75]);
  pot(B.x + 0.8, 12.6, 1.8, 0.5, fh); pot(E - 0.8, 12.6, 1.8, 0.5, fh); pot(B.x + 0.8, 28.2, 1.6, 0.45, fh); pot(E - 0.8, 28.2, 1.6, 0.45, fh);

  // ---- two switchback stairs, one in each of two opposite courtyard corners
  H.stairs.forEach((st, idx) => {
    const dir = idx === 0 ? 1 : -1, entry = idx === 0 ? st.z : st.z + st.d, n = 10, riser = fh / 2 / n, tread = (st.d - 0.4) / n, half = st.w / 2;
    const zOf = (s: number) => entry + dir * s;
    const span = (a: number, b: number): R => (dir > 0 ? [zOf(a), zOf(b)] : [zOf(b), zOf(a)]);
    for (let k = 1; k <= n; k++) bx("stone", [st.x, st.x + half - 0.05], [0, k * riser], span((k - 1) * tread, k * tread));
    bx("stone", [st.x, st.x + st.w], [0, fh / 2], span(n * tread, n * tread + 0.4));
    for (let k = 1; k <= n; k++) bx("stone", [st.x + half + 0.05, st.x + st.w], [0, fh / 2 + k * riser], span(n * tread - k * tread, n * tread - (k - 1) * tread));
    bx("plaster", [st.x + half - 0.05, st.x + half + 0.05], [0, fh], span(0, n * tread));
  });
  // ---- covered link from the hotel entrance to the foot of the hall's stairs, with paving
  const Lk = H.link, xe = Lk.x + Lk.w;
  bx("stone", [Lk.x, xe], [-0.2, 0], [cz - 3, cz + 3]);
  for (let x = Lk.x + 0.4; x <= xe + 0.01; x += 4.0) for (const z of [cz - 1.4, cz + 1.4]) bx("timber", [x - 0.08, x + 0.08], [0, 3.0], [z - 0.08, z + 0.08]);   // posts every four metres
  for (let x = Lk.x; x <= xe + 0.01; x += 1.0) bx("timber", [x - 0.06, x + 0.06], [3.0, 3.16], [cz - 1.65, cz + 1.65]);                                        // cross beams
  for (let k = 0; k < 14; k++) bx("timber", [Lk.x, xe], [3.16, 3.2], [cz - 1.5 + k * 0.23 - 0.025, cz - 1.5 + k * 0.23 + 0.025]);                              // slatted roof: shade without a solid lid

  // ---- courtyard: pergola, bar, standing tables, low bollard lights
  const pe = c.x + c.w - 1.2;
  for (const z of [c.z + 11.5, c.z + 15.5, c.z + 19.5]) for (const x of [pe - 1.7, pe]) bx("timber", [x - 0.07, x + 0.07], [0, 2.7], [z - 0.07, z + 0.07]);
  for (const z of [c.z + 11.5, c.z + 15.5, c.z + 19.5]) bx("timber", [pe - 1.85, pe + 0.15], [2.7, 2.8], [z - 0.06, z + 0.06]);
  for (let z = c.z + 11.5; z <= c.z + 19.5; z += 0.55) bx("timber", [pe - 1.9, pe + 0.2], [2.8, 2.85], [z - 0.025, z + 0.025]);
  bx("earth", [c.x + c.w - 0.9, c.x + c.w], [0, 1.1], [c.z + 12, c.z + 15.5]);
  bx("stone", [c.x + c.w - 1.0, c.x + c.w], [1.1, 1.17], [c.z + 11.9, c.z + 15.6]);
  for (const [tx, tz] of [[pe - 0.9, c.z + 17.2], [pe - 1.6, c.z + 18.6], [K.x + K.w / 2 - 1.4, K.z - 0.7], [K.x + K.w / 2 + 1.4, K.z - 0.9], [K.x + K.w / 2, K.z + K.d + 0.8]] as const) {
    bx("timberDark", [tx - 0.05, tx + 0.05], [0, 1.05], [tz - 0.05, tz + 0.05]);
    add("deck", new THREE.CylinderGeometry(0.4, 0.4, 0.05, 20).translate(tx, 1.08, tz));
  }
  for (const [bxx, bz] of [[K.x - 0.2, K.z + 1], [K.x - 0.2, K.z + K.d - 1], [K.x + K.w + 0.2, K.z + 1], [K.x + K.w + 0.2, K.z + K.d - 1]] as const) {
    add("stone", new THREE.CylinderGeometry(0.08, 0.1, 0.5, 8).translate(bxx, 0.25, bz));
    add("glow", new THREE.CylinderGeometry(0.07, 0.07, 0.08, 8).translate(bxx, 0.54, bz));
  }
  // ---- trees: broad shade trees in the courtyard, tall shade trees outside the outer walls (set apart from the walls)
  const T: TreeGeo = { bark: [], leaves: [], core: [] };
  const inner: [number, number][] = [[c.x + 1.1, c.z + c.d * 0.45], [c.x + c.w - 1.0, c.z + c.d * 0.3], [c.x + c.w - 1.0, c.z + c.d * 0.72], [c.x + 1.1, c.z + c.d * 0.82]];
  inner.forEach(([x, z], i) => buildTree({ x, z, height: 7.4 + (i % 2) * 0.8, spread: 3.0, trunkR: 0.2, leaves: 260, leafSize: 1.15, seed: 101 + i * 37 }, T));
  const outer: [number, number][] = [];
  const zoneW = H.zone.w;
  for (let x = 3.0; x < zoneW - 1.5; x += 6.4) { outer.push([x, -dims.tree_gap_m]); outer.push([x + 2.0, D + dims.tree_gap_m]); }
  for (let z = wd + 3.0; z < D - wd - 2; z += 6.4) outer.push([-dims.tree_gap_m, z]);
  outer.forEach(([x, z], i) => buildTree({ x, z, height: 10.5 + (i % 3) * 0.9, spread: 3.2, trunkR: 0.28, leaves: 300, leafSize: 1.3, seed: 900 + i * 53 }, T));

  // =====================================================================================================================
  // Garden between the hotel and the hall: a stone promenade on the hall's axis with a slatted covered walk over it, two long reflecting pools,
  // rows of date palms, lawns with flower beds and shrubs, shade trees, benches, lantern posts and stone walkways across the lawns.
  // =====================================================================================================================
  const G = H.garden, gx0 = G.x, gx1 = G.x + G.w, pw = dims.promenade_width_m, pwd = dims.garden_pool_width_m, px0 = gx0 + 3, px1 = gx1 - 3;
  const P2: PalmGeo = { trunk: [], fronds: [] };
  if (G.w > 6) {
    bx("stone", [gx0, gx1], [-0.2, 0], [cz - pw / 2, cz + pw / 2]);                                           // promenade
    for (const z of [cz - pw / 2, cz + pw / 2 - 0.12]) bx("stoneDark", [gx0, gx1], [0, 0.012], [z, z + 0.12]);
    for (const z of [cz - 0.9, cz + 0.9]) bx("brass", [gx0, gx1], [0, 0.01], [z - 0.015, z + 0.015]);
    for (const [a, b] of [[gx0, px0], [px1, gx1]] as const) bx("stone", [a, b], [-0.2, 0], [cz - 8.9, cz + 8.9]);   // plazas at both ends
    for (const z0 of [cz - 8.9, cz + 7.6]) bx("stone", [gx0, gx1], [-0.2, 0], [z0, z0 + 1.3]);               // walkways along the outer edge of the pools
    for (const x0 of [px0 + 6, px1 - 6]) for (const side of [-1, 1]) {                                        // walkways across the lawns, to the outer beds
      const za = side < 0 ? 2.6 : cz + 8.9, zb = side < 0 ? cz - 8.9 : D - 2.6;
      bx("stone", [x0 - 0.8, x0 + 0.8], [-0.2, 0], [za, zb]);
    }
    const poolAt = (x0: number, x1: number, z0: number, z1: number) => {
      for (const [x, z] of [[[x0 - 0.3, x1 + 0.3], [z0 - 0.3, z0]], [[x0 - 0.3, x1 + 0.3], [z1, z1 + 0.3]], [[x0 - 0.3, x0], [z0, z1]], [[x1, x1 + 0.3], [z0, z1]]] as [R, R][]) bx("stone", x, [0.05, 0.12], z);
      bx("poolTile", [x0, x1], [-1.2, -1.15], [z0, z1]);
      for (const [x, z] of [[[x0 - 0.1, x0], [z0, z1]], [[x1, x1 + 0.1], [z0, z1]], [[x0, x1], [z0 - 0.1, z0]], [[x0, x1], [z1, z1 + 0.1]]] as [R, R][]) bx("poolTile", x, [-1.2, -0.2], z);
      bx("water", [x0, x1], [-0.14, -0.12], [z0, z1]);
    };
    poolAt(px0 + 0.3, px1 - 0.3, cz - pw / 2 - 0.3 - pwd, cz - pw / 2 - 0.3); poolAt(px0 + 0.3, px1 - 0.3, cz + pw / 2 + 0.3, cz + pw / 2 + 0.3 + pwd);
    for (const [z0, z1] of [[0.6, cz - 8.9], [cz + 8.9, D - 0.6]] as const) bx("grass", [gx0 + 0.4, gx1 - 0.4], [-0.13, -0.04], [z0, z1]);   // lawns
    for (const [z0, z1] of [[0.6, 2.6], [D - 2.6, D - 0.6]] as const) bx("soil", [gx0 + 0.4, gx1 - 0.4], [-0.13, 0.1], [z0, z1]);                   // flower beds
    const fr = rng(4242);
    for (let i = 0; i < 270; i++) {
      const bedN = fr() < 0.5, zz = bedN ? 0.8 + fr() * 1.6 : D - 2.4 + fr() * 1.6, xx = gx0 + 0.8 + fr() * (G.w - 1.6);
      const blob = new THREE.IcosahedronGeometry(0.09 + fr() * 0.05, 0); blob.translate(xx, 0.16 + fr() * 0.12, zz); add(["flowerA", "flowerB", "flowerC"][i % 3]!, blob);
    }
    for (let x = gx0 + 1.6; x < gx1 - 1; x += 3.2) for (const zz of [1.7, D - 1.7]) buildTree({ x, z: zz, height: 1.35, spread: 0.85, trunkR: 0.04, leaves: 44, leafSize: 0.5, seed: 3000 + Math.floor(x * 7 + zz) }, T);   // shrubs
    for (let x = px0 + 1.5, k = 0; x < px1; x += 4.5, k++) for (const side of [-1, 1]) buildPalm(x, cz + side * 9.9, 8.2 + ((k + (side > 0 ? 1 : 0)) % 3) * 0.7, 5000 + k * 31 + (side > 0 ? 7 : 0), P2);   // date palms
    for (const [x, z] of [[gx0 + 8, 5.8], [gx0 + 16.5, 6.6], [gx0 + 25, 5.6], [gx0 + 8, D - 5.8], [gx0 + 16.5, D - 6.6], [gx0 + 25, D - 5.6]] as const) buildTree({ x, z, height: 8.4, spread: 2.9, trunkR: 0.22, leaves: 250, leafSize: 1.15, seed: 7000 + Math.floor(x + z) }, T);   // shade trees on the lawns
    for (const x0 of [gx0 + 9, gx0 + 22]) for (const side of [-1, 1]) {                                        // benches along the walkways, facing the promenade
      const zc = cz + side * 8.25;
      bx("timber", [x0, x0 + 1.8], [0.42, 0.47], [zc - 0.22, zc + 0.22]);
      bx("timber", [x0, x0 + 1.8], [0.5, 0.85], [zc + side * 0.2, zc + side * 0.24 + (side < 0 ? 0 : 0)].sort((a, b) => a - b) as R);
      for (const xe2 of [x0, x0 + 1.68]) bx("stone", [xe2, xe2 + 0.12], [0, 0.42], [zc - 0.22, zc + 0.22]);
    }
    for (let x = gx0 + 2.5; x < gx1 - 1.5; x += dims.lantern_spacing_m) for (const side of [-1, 1]) {            // lantern posts along the promenade
      const zl = cz + side * (pw / 2 + 0.2);
      bx("stone", [x - 0.07, x + 0.07], [0, 1.15], [zl - 0.07, zl + 0.07]); bx("brass", [x - 0.1, x + 0.1], [1.15, 1.2], [zl - 0.1, zl + 0.1]);
      add("glow", new THREE.SphereGeometry(0.1, 12, 8).translate(x, 1.3, zl));
    }
  }
  T.bark.push(...P2.trunk);

  // ---- site boundary line (brass strip on the ground)
  const bnd = 0.12;
  bx("boundary", [0, H.site.w], [0.005, 0.02], [0, bnd]); bx("boundary", [0, H.site.w], [0.005, 0.02], [D - bnd, D]);
  bx("boundary", [0, bnd], [0.005, 0.02], [0, D]); bx("boundary", [H.site.w - bnd, H.site.w], [0.005, 0.02], [0, D]);

  // =====================================================================================================================
  // The guest room: third room of the north wing, ground floor, laid out like a typical international hotel room.
  // Wing coordinates for the north wing: x = u (along the wing), z = v (v = 0 at the outer wall with the large window, v = rd at the door).
  // Entrance hall (wardrobe on one side, bathroom on the other) -> bedroom: bed with its head on the side wall, TV on a console opposite,
  // desk and lounge chair at the window.
  // =====================================================================================================================
  const u0 = show.x, u1 = show.x + show.w, uc = (u0 + u1) / 2, ua = u0 + 0.15, ub = u1 - 0.15;
  const bx0 = u0 + 1.75, bv0 = 3.9;                                                                           // the bathroom: u from bx0 to ub, v from bv0 to the door wall
  const dry = (k: string, x: R, y: R, z: R) => bx(k, x, y, z);
  dry("timber", [ua, ub], [0, 0.05], [back, rd]); dry("stone", [bx0, ub], [0, 0.06], [bv0, rd]);              // timber floor in the bedroom, one continuous stone floor in the bathroom
  dry("timber", [ua, ub], [wall - 0.03, wall], [back, rd]);                                                  // timber plank ceiling
  dry("plaster", [ua, ua + 0.04], [0, wall], [back, rd]); dry("plaster", [ub - 0.04, ub], [0, wall], [back, bv0 - 0.12]);   // clay plaster on the side walls
  { const wl = uc - dims.window_width_m / 2, wr = uc + dims.window_width_m / 2;                                // plaster on the window wall, round the large window and never across it
    dry("plaster", [ua, wl], [0, wall], [back, back + 0.03]); dry("plaster", [wr, ub], [0, wall], [back, back + 0.03]);
    dry("plaster", [wl, wr], [0, 0.35], [back, back + 0.03]); dry("plaster", [wl, wr], [2.75, wall], [back, back + 0.03]);
    dry("stone", [wl, wr], [0.35, 0.39], [back - 0.02, back + 0.2]); }                                         // a stone window sill
  // bathroom shell: partition to the bedroom, partition to the hall with a door, tadelakt lining inside
  dry("plaster", [bx0 - 0.12, ub], [0, wall], [bv0 - 0.12, bv0]);
  dry("plaster", [bx0 - 0.12, bx0], [0, wall], [bv0, 4.6]); dry("plaster", [bx0 - 0.12, bx0], [0, wall], [5.5, rd]); dry("plaster", [bx0 - 0.12, bx0], [2.1, wall], [4.6, 5.5]);
  dry("leaf", [bx0 - 0.1, bx0 - 0.02], [0.03, 2.1], [4.62, 5.48]);                                            // a gap under the door lets fresh air in from the bedroom
  dry("brass", [bx0 - 0.115, bx0 - 0.1], [0.12, 0.42], [4.75, 5.35]);                                       // and a louvred grille low in the door
  const lin = (x: R, y: R, z: R) => dry("tadelakt", x, y, z);
  lin([bx0, ub], [0, 2.6], [bv0, bv0 + 0.03]); lin([bx0, bx0 + 0.03], [0, 2.6], [bv0, 4.6]); lin([bx0, bx0 + 0.03], [0, 2.6], [5.5, rd]); lin([bx0, ub], [0, 2.6], [rd - 0.03, rd]); lin([ub - 0.03, ub], [0, 2.6], [bv0, rd]);
  dry("glow", [bx0 + 0.05, ub - 0.05], [2.58, 2.62], [bv0 + 0.03, bv0 + 0.1]);
  { const sh = bathroomShaft(u1, dims); dry("tadelakt", [sh.u[0] - 0.02, sh.u[1]], [0, 2.6], [sh.v[0] - 0.02, sh.v[0]]); dry("tadelakt", [sh.u[0] - 0.02, sh.u[0]], [0, 2.6], [sh.v[0], sh.v[1]]);
    dry("steel", [sh.u[0] + 0.02, sh.u[1] - 0.02], [2.2, 2.55], [sh.v[0] - 0.04, sh.v[0] - 0.02]);                   // extract grille in the corner shaft
    for (let y = 2.24; y < 2.52; y += 0.05) dry("stoneDark", [sh.u[0] + 0.04, sh.u[1] - 0.04], [y, y + 0.015], [sh.v[0] - 0.05, sh.v[0] - 0.04]); }                               // warm indirect strip above the wet wall
  // the bath: a soaking tub along the back wall of the bathroom, a rain shower over it, a glass screen, a brass filler
  dry("linen", [bx0 + 0.15, bx0 + 1.95], [0, 0.55], [4.0, 4.8]); dry("tadelakt", [bx0 + 0.27, bx0 + 1.83], [0.55, 0.57], [4.12, 4.68]);
  dry("brass", [bx0 + 0.13, bx0 + 0.17], [0.55, 0.95], [4.38, 4.42]); dry("brass", [bx0 + 0.13, bx0 + 0.3], [0.93, 0.97], [4.38, 4.42]);
  add("brass", new THREE.CylinderGeometry(0.17, 0.17, 0.03, 18).translate(bx0 + 1.0, 2.45, 4.25)); dry("brass", [bx0 + 0.99, bx0 + 1.01], [2.45, 2.6], [bv0 + 0.03, bv0 + 0.06]);
  dry("brass", [bx0 + 0.99, bx0 + 1.01], [1.1, 1.14], [bv0 + 0.03, 4.22]); dry("brass", [bx0 + 0.7, bx0 + 0.74], [1.0, 1.2], [bv0 + 0.03, bv0 + 0.09]);
  dry("glass", [bx0 + 0.15, bx0 + 1.1], [0.55, 2.05], [4.83, 4.86]); dry("brass", [bx0 + 0.15, bx0 + 1.1], [2.05, 2.08], [4.83, 4.86]);
  // the toilet: wall-hung pan with a seat and lid, a flush plate in a stone panel, a brass paper holder
  add("linen", new THREE.CylinderGeometry(0.17, 0.14, 0.2, 20).scale(1.3, 1, 1).translate(ub - 0.45, 0.4, 5.15));
  dry("linen", [ub - 0.62, ub - 0.18], [0.45, 0.49], [4.97, 5.33]); dry("linen", [ub - 0.12, ub - 0.04], [0.5, 0.95], [4.99, 5.31]); dry("linen", [ub - 0.18, ub - 0.1], [0.5, 0.78], [4.99, 5.31]);
  dry("stone", [ub - 0.1, ub - 0.02], [0.4, 1.2], [4.9, 5.4]); dry("glow", [ub - 0.12, ub - 0.1], [0.95, 1.0], [5.1, 5.2]);
  dry("brass", [ub - 0.1, ub - 0.04], [0.7, 0.74], [4.7, 4.85]);
  // the vanity on the door wall: a floating stone slab with a basin, a wall mixer, a large backlit mirror and a round brass shaving mirror
  dry("stone", [bx0 + 0.2, bx0 + 1.5], [0.8, 0.88], [5.45, rd - 0.03]); dry("glow", [bx0 + 0.2, bx0 + 1.5], [0.7, 0.73], [5.5, rd - 0.1]);
  add("linen", new THREE.CylinderGeometry(0.2, 0.17, 0.09, 22).scale(1.2, 1, 1).translate(bx0 + 0.85, 0.93, 5.78));
  dry("brass", [bx0 + 0.84, bx0 + 0.86], [0.98, 1.12], [rd - 0.06, rd - 0.03]); dry("brass", [bx0 + 0.84, bx0 + 0.86], [1.1, 1.13], [rd - 0.16, rd - 0.03]);
  dry("mirror", [bx0 + 0.2, bx0 + 1.5], [1.15, 2.3], [rd - 0.06, rd - 0.04]);
  for (const [x, y, z] of [[[bx0 + 0.17, bx0 + 1.53], [2.3, 2.34], [rd - 0.08, rd - 0.03]], [[bx0 + 0.17, bx0 + 1.53], [1.11, 1.15], [rd - 0.08, rd - 0.03]], [[bx0 + 0.17, bx0 + 0.2], [1.11, 2.34], [rd - 0.08, rd - 0.03]], [[bx0 + 1.5, bx0 + 1.53], [1.11, 2.34], [rd - 0.08, rd - 0.03]]] as [R, R, R][]) dry("brass", x, y, z);
  dry("glow", [bx0 + 0.1, bx0 + 1.6], [1.05, 1.08], [rd - 0.04, rd - 0.01]); dry("glow", [bx0 + 0.1, bx0 + 1.6], [2.36, 2.39], [rd - 0.04, rd - 0.01]);   // backlight
  add("mirror", new THREE.CylinderGeometry(0.15, 0.15, 0.03, 24).rotateX(Math.PI / 2).translate(bx0 + 1.78, 1.5, rd - 0.32));
  add("brass", new THREE.TorusGeometry(0.16, 0.012, 8, 28).translate(bx0 + 1.78, 1.5, rd - 0.32)); dry("brass", [bx0 + 1.77, bx0 + 1.79], [1.45, 1.47], [rd - 0.32, rd - 0.03]);
  dry("brass", [bx0 + 0.3, bx0 + 1.3], [1.35, 1.38], [bv0 + 0.03, bv0 + 0.1]); dry("linen", [bx0 + 0.35, bx0 + 1.0], [1.38, 1.5], [bv0 + 0.03, bv0 + 0.1]);  // towel rail with folded towels (on the tub wall)
  // entrance hall: wardrobe with mirrored sliding doors
  dry("timber", [ua + 0.04, ua + 0.6], [0, 2.3], [4.15, 5.85]); dry("mirror", [ua + 0.6, ua + 0.63], [0.08, 2.25], [4.2, 5.0]); dry("timber", [ua + 0.6, ua + 0.63], [0.08, 2.25], [5.0, 5.8]);
  dry("brass", [ua + 0.63, ua + 0.66], [1.0, 1.25], [4.95, 4.98]); dry("brass", [ua + 0.63, ua + 0.66], [1.0, 1.25], [5.02, 5.05]);
  // bedroom: bed with the head against the right side wall, upholstered headboard, bedside tables with lamps, bench, rug
  dry("rug", [ub - 3.3, ub - 0.3], [0.05, 0.065], [1.05, 3.6]);
  dry("timber", [ub - 2.15, ub - 0.05], [0.14, 0.4], [1.4, 3.2]); dry("linen", [ub - 2.1, ub - 0.08], [0.4, 0.7], [1.42, 3.18]);
  dry("fabric", [ub - 0.13, ub - 0.03], [0.4, 1.5], [1.15, 3.45]); dry("brass", [ub - 0.14, ub - 0.12], [1.5, 1.53], [1.15, 3.45]);
  for (const [p0, p1] of [[1.5, 2.2], [2.4, 3.1]] as const) { dry("cushion", [ub - 0.62, ub - 0.18], [0.7, 0.88], [p0, p0 + 0.5]); dry("linen", [ub - 0.7, ub - 0.28], [0.7, 0.8], [p1 - 0.5, p1]); }
  dry("linen", [ub - 1.9, ub - 0.7], [0.7, 0.74], [1.42, 3.18]); dry("cushion", [ub - 1.15, ub - 0.9], [0.7, 0.76], [1.42, 3.18]);        // folded duvet and a throw across the bed
  for (const [z0, z1] of [[0.85, 1.3], [3.3, 3.75]] as const) {
    dry("stoneDark", [ub - 0.5, ub - 0.05], [0.42, 0.46], [z0, z1]); dry("timber", [ub - 0.48, ub - 0.07], [0, 0.42], [z0 + 0.02, z1 - 0.02]);
    add("glow", new THREE.SphereGeometry(0.1, 12, 10).translate(ub - 0.28, 0.72, (z0 + z1) / 2)); add("brass", new THREE.CylinderGeometry(0.012, 0.012, 0.22, 6).translate(ub - 0.28, 0.57, (z0 + z1) / 2));
    dry("glow", [ub - 0.05, ub - 0.02], [1.35, 1.6], [(z0 + z1) / 2 - 0.05, (z0 + z1) / 2 + 0.05]);
  }
  dry("fabric", [ub - 2.75, ub - 2.35], [0.0, 0.45], [1.5, 3.1]);                                                                  // bench at the foot of the bed
  dry("timber", [ub - 0.03, ub - 0.0], [1.75, 2.45], [1.5, 3.1]); dry("glass", [ub - 0.05, ub - 0.03], [1.78, 2.42], [1.53, 3.07]);  // picture above the bed
  // television on a console opposite the bed
  dry("timber", [ua + 0.04, ua + 0.52], [0.3, 0.62], [1.35, 3.05]); dry("brass", [ua + 0.04, ua + 0.52], [0.28, 0.3], [1.35, 3.05]);
  dry("tv", [ua + 0.06, ua + 0.1], [1.0, 1.72], [1.55, 2.85]); dry("steel", [ua + 0.04, ua + 0.06], [0.98, 1.74], [1.53, 2.87]); dry("steel", [ua + 0.1, ua + 0.2], [0.66, 0.7], [1.9, 2.5]);
  // desk and desk chair at the window, and a lounge chair with a side table
  dry("stoneDark", [ua + 0.2, ua + 1.6], [0.72, 0.76], [0.5, 1.1]); for (const [x, z] of [[ua + 0.22, 0.52], [ua + 1.56, 0.52], [ua + 0.22, 1.06], [ua + 1.56, 1.06]] as const) dry("brass", [x, x + 0.025], [0, 0.72], [z, z + 0.025]);
  add("glow", new THREE.SphereGeometry(0.08, 10, 8).translate(ua + 1.35, 0.9, 0.7)); dry("brass", [ua + 1.34, ua + 1.36], [0.76, 0.85], [0.69, 0.71]);
  dry("fabric", [ua + 0.65, ua + 1.1], [0.42, 0.5], [1.3, 1.75]); dry("fabric", [ua + 0.65, ua + 1.1], [0.5, 0.98], [1.73, 1.78]); dry("brass", [ua + 0.86, ua + 0.88], [0, 0.42], [1.5, 1.52]);
  dry("fabric", [ub - 2.1, ub - 1.5], [0.12, 0.45], [0.55, 1.15]); dry("fabric", [ub - 2.1, ub - 1.5], [0.45, 0.95], [0.55, 0.7]); dry("cushion", [ub - 1.95, ub - 1.55], [0.45, 0.55], [0.7, 1.1]);
  add("brass", new THREE.CylinderGeometry(0.25, 0.25, 0.03, 20).translate(ub - 1.15, 0.5, 0.85)); dry("brass", [ub - 1.16, ub - 1.14], [0, 0.5], [0.84, 0.86]);
  // curtains: a sheer and two drapes along the window wall
  dry("curtain", [ua + 0.5, ua + 1.0], [0.05, 2.9], [back + 0.08, back + 0.1]); dry("curtain", [ub - 1.0, ub - 0.5], [0.05, 2.9], [back + 0.08, back + 0.1]);   // light sheers by the drapes, so the window stays clear
  dry("brass", [ua, ub], [2.95, 2.98], [back + 0.06, back + 0.09]);                                   // curtain rail
  dry("fabric", [ua, ua + 0.5], [0.02, 2.95], [back + 0.08, back + 0.2]); dry("fabric", [ub - 0.5, ub], [0.02, 2.95], [back + 0.08, back + 0.2]);
  for (const [x, z] of [[uc - 0.6, 2.0], [uc + 0.6, 3.2], [bx0 + 1.1, 5.0]] as const) dry("glow", [x - 0.18, x + 0.18], [wall - 0.05, wall - 0.03], [z - 0.18, z + 0.18]);   // recessed lights
  const roomLights: [number, number, number][] = [[uc - 0.2, 2.5, 2.4], [(bx0 + ub) / 2, 2.5, 5.0], [Lb.x + 4, 2.7, Lb.z + 5], [Lb.x + 4, 2.7, Lb.z + 10], [Kt.x + 4, 2.7, Kt.z + 3.5], [B.x + 3.9, fh + 2.8, B.z + 15]];

  const flatten = (k: string) => { const g = merge(L[k] ?? []); return g; };
  const earth = flatten("earth"); applyWorldUV(earth, tile);
  return {
    earth, plaster: flatten("plaster"), timber: flatten("timber"), timberDark: flatten("timberDark"), tile: flatten("tile"), stone: flatten("stone"), stoneDark: flatten("stoneDark"), deck: flatten("deck"),
    tadelakt: flatten("tadelakt"), water: flatten("water"), poolTile: flatten("poolTile"), glass: flatten("glass"), mirror: flatten("mirror"), tv: flatten("tv"), curtain: flatten("curtain"),
    brass: flatten("brass"), steel: flatten("steel"), linen: flatten("linen"), fabric: flatten("fabric"), sofa: flatten("sofa"), cushion: flatten("cushion"), rug: flatten("rug"), leaf: flatten("leaf"),
    trunk: flatten("trunk"), foliage: flatten("foliage"), glow: flatten("glow"), boundary: flatten("boundary"),
    bark: mergeTree(T.bark), leaves: mergeTree(T.leaves), core: mergeTree(T.core), fronds: mergeTree(P2.fronds),
    grass: flatten("grass"), soil: flatten("soil"), flowerA: flatten("flowerA"), flowerB: flatten("flowerB"), flowerC: flatten("flowerC"),
    courtLights: [[c.x + 1.5, 3.0, c.z + 2], [c.x + c.w - 1.5, 3.0, c.z + 2], [c.x + 1.5, 3.0, c.z + c.d - 2], [c.x + c.w - 1.5, 3.0, c.z + c.d - 2], [c.x + c.w / 2, 3.2, c.z + c.d / 2]],
    roomLights, height: H2 + 0.9,
  };
}
