// Procedural concept model of the two-storey courtyard hotel (a hacienda). All sizes come from content/models/hotel.json and the layout code.
// World axes are the same as the plan: x east, y up, z south. The meeting hall (built by buildHall) is placed at the hall's own centre.
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { applyWorldUV } from "./earthMaterial";
import type { HaciendaLayout, HotelDims, Rect } from "../../lib/hotelLayout";
import { showcaseRoom } from "../../lib/hotelLayout";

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
  stone: THREE.BufferGeometry; deck: THREE.BufferGeometry; tadelakt: THREE.BufferGeometry; water: THREE.BufferGeometry; poolTile: THREE.BufferGeometry;
  glass: THREE.BufferGeometry; brass: THREE.BufferGeometry; linen: THREE.BufferGeometry; leaf: THREE.BufferGeometry; trunk: THREE.BufferGeometry; foliage: THREE.BufferGeometry;
  glow: THREE.BufferGeometry; boundary: THREE.BufferGeometry; rug: THREE.BufferGeometry;
  /** Light points (warm) for the courtyard and the guest room. */
  courtLights: [number, number, number][]; roomLight: [number, number, number];
  height: number;
}

export function buildHotel(H: HaciendaLayout, dims: HotelDims, tile: number): HotelParts {
  const D = H.site.d, fh = dims.floor_height_m, rd = dims.room_depth_m, wd = H.wingDepth, slab = dims.slab_m, back = dims.back_wall_m, party = 0.3, front = 0.25;
  const H2 = 2 * fh, yOut = H2 + 0.9, yIn = H2 + 0.25;
  const L: Record<string, THREE.BufferGeometry[]> = {};
  const add = (k: string, g: THREE.BufferGeometry) => { (L[k] ??= []).push(g); };
  const mapFor = (wing: Wing) => (u: number, v: number, y: number) => wing === "n" ? new THREE.Vector3(u, y, v) : wing === "s" ? new THREE.Vector3(u, y, D - v) : new THREE.Vector3(v, y, u);
  /** A box in wing coordinates: u along the wing, v from the outside wall towards the courtyard. */
  const wb = (wing: Wing, k: string, u0: number, u1: number, v0: number, v1: number, y0: number, y1: number) => {
    if (wing === "n") add(k, box([u0, u1], [y0, y1], [v0, v1]));
    else if (wing === "s") add(k, box([u0, u1], [y0, y1], [D - v1, D - v0]));
    else add(k, box([v0, v1], [y0, y1], [u0, u1]));
  };
  const wings: [Wing, Rect[]][] = [["n", H.north], ["s", H.south], ["w", H.west]];
  const uOf = (wing: Wing, r: Rect): R => (wing === "w" ? [r.z, r.z + r.d] : [r.x, r.x + r.w]);
  const show = showcaseRoom(H);

  for (const [wing, rooms] of wings) {
    if (!rooms.length) continue;
    const [uStart] = uOf(wing, rooms[0]!), [, uEnd] = uOf(wing, rooms[rooms.length - 1]!);
    rooms.forEach((r, i) => {
      const [u0, u1] = uOf(wing, r), rw = u1 - u0, uc = (u0 + u1) / 2;
      wb(wing, "earth", u0, u1, 0, back, 0, H2 + 0.55);                                             // outer wall of rammed earth, up to the roof line
      for (let f = 0; f < 2; f++) {
        const y0 = f * fh, top = (f + 1) * fh - slab;
        wb(wing, "earth", u0 - 0.15, u0 + 0.15, back, rd, y0, top);                                // party wall
        if (i === rooms.length - 1) wb(wing, "earth", u1 - 0.15, u1 + 0.15, back, rd, y0, top);
        const dA = u0 + 0.12 * rw, dB = dA + 1.0, wA = u0 + 0.5 * rw, wB = u1 - 0.12 * rw;           // front wall under the gallery: door, then window
        wb(wing, "plaster", u0, dA, rd, rd + front, y0, top);
        wb(wing, "plaster", dA, dB, rd, rd + front, y0 + 2.2, top);
        wb(wing, "plaster", dB, wA, rd, rd + front, y0, top);
        wb(wing, "plaster", wA, wB, rd, rd + front, y0, y0 + 0.9);
        wb(wing, "plaster", wA, wB, rd, rd + front, y0 + 2.3, top);
        wb(wing, "plaster", wB, u1, rd, rd + front, y0, top);
        wb(wing, "leaf", dA + 0.03, dB - 0.03, rd + 0.02, rd + 0.08, y0, y0 + 2.2);
        wb(wing, "glass", wA, wB, rd + 0.09, rd + 0.12, y0 + 0.9, y0 + 2.3);
        wb(wing, "timber", wA - 0.04, wB + 0.04, rd + 0.05, rd + 0.16, y0 + 0.86, y0 + 0.93);
        wb(wing, "timber", wA - 0.04, wB + 0.04, rd + 0.05, rd + 0.16, y0 + 2.3, y0 + 2.37);
        wb(wing, "timber", (wA + wB) / 2 - 0.02, (wA + wB) / 2 + 0.02, rd + 0.05, rd + 0.14, y0 + 0.9, y0 + 2.3);
        wb(wing, "glass", uc - 0.4, uc + 0.4, -0.04, -0.01, y0 + 2.2, y0 + 2.8);                      // high window in the outer wall (bathroom)
      }
      wb(wing, "stone", u0, u1, rd, wd, -0.2, 0);                                                     // paving of the ground gallery
      wb(wing, "timber", u0, u1, 0, wd, fh - slab, fh);                                               // first-floor slab, also the balcony floor
      wb(wing, "timber", u0, u1, 0, wd, H2 - slab, H2);                                               // first-floor ceiling, also the balcony soffit
      // ground-floor arcade
      const openW = Math.min(rw - 0.9, 3.2), g = arch(rw, fh - slab, 0.45, openW, 1.55);
      const pos = wing === "n" ? [uc, wd - 0.25] : wing === "s" ? [uc, D - (wd - 0.25)] : [wd - 0.25, uc];
      g.rotateY(wing === "n" ? 0 : wing === "s" ? Math.PI : Math.PI / 2); g.translate(pos[0]!, 0, pos[1]!);
      add("earth", g);
      // first-floor balcony: posts and rails
      wb(wing, "timber", u0 - 0.09, u0 + 0.09, wd - 0.3, wd - 0.12, fh, H2 + 0.3);
      if (i === rooms.length - 1) wb(wing, "timber", u1 - 0.09, u1 + 0.09, wd - 0.3, wd - 0.12, fh, H2 + 0.3);
      for (const y of [fh + 0.95, fh + 0.5]) wb(wing, "timber", u0, u1, wd - 0.25, wd - 0.17, y, y + 0.06);
      for (let k = 1; k < 6; k++) wb(wing, "timber", u0 + (rw * k) / 6 - 0.015, u0 + (rw * k) / 6 + 0.015, wd - 0.23, wd - 0.19, fh, fh + 0.95);
    });
    // roof of the wing: tiles sloping down towards the courtyard, with a deep eave over the balcony
    const roofPoly: [number, number][] = [[-0.3, yOut], [wd + 0.7, yIn], [wd + 0.7, yIn - 0.16], [-0.3, yOut - 0.16]];
    const ends: R = wing === "w" ? [uStart + 0.7, uEnd - 0.7] : [uStart - 0.3, uEnd + 0.3];
    add("tile", prism(mapFor(wing), roofPoly, ends[0], ends[1]));
    add("timberDark", prism(mapFor(wing), [[wd + 0.64, yIn - 0.02], [wd + 0.7, yIn], [wd + 0.7, yIn - 0.3], [wd + 0.64, yIn - 0.3]], ends[0], ends[1]));   // fascia board
    // end walls of the wing
    if (wing !== "w") {
      wb(wing, "earth", uStart - 0.0, uStart + back, back, wd, 0, H2 + 0.55);
      wb(wing, "earth", uEnd - back, uEnd, back, wd, 0, H2 + 0.55);
    }
  }
  // ---- stone floor of the courtyard around the pool, and the deck
  const c = H.courtyard, P = H.pool, K = H.deck;
  const slabs: [R, R][] = [[[c.x, c.x + c.w], [c.z, K.z]], [[c.x, c.x + c.w], [K.z + K.d, c.z + c.d]], [[c.x, K.x], [K.z, K.z + K.d]], [[K.x + K.w, c.x + c.w], [K.z, K.z + K.d]]];
  for (const [x, z] of slabs) add("stone", box(x, [-0.2, 0], z));
  const deckBars: [R, R][] = [[[K.x, K.x + K.w], [K.z, P.z]], [[K.x, K.x + K.w], [P.z + P.d, K.z + K.d]], [[K.x, P.x], [P.z, P.z + P.d]], [[P.x + P.w, K.x + K.w], [P.z, P.z + P.d]]];
  for (const [x, z] of deckBars) add("deck", box(x, [0, 0.05], z));
  // pool: coping, basin walls, floor and water
  const cop = 0.3;
  for (const [x, z] of [[[P.x - cop, P.x + P.w + cop], [P.z - cop, P.z]], [[P.x - cop, P.x + P.w + cop], [P.z + P.d, P.z + P.d + cop]], [[P.x - cop, P.x], [P.z, P.z + P.d]], [[P.x + P.w, P.x + P.w + cop], [P.z, P.z + P.d]]] as [R, R][]) add("stone", box(x, [0.05, 0.12], z));
  add("poolTile", box([P.x, P.x + P.w], [-1.35, -1.3], [P.z, P.z + P.d]));
  for (const [x, z] of [[[P.x - 0.1, P.x], [P.z, P.z + P.d]], [[P.x + P.w, P.x + P.w + 0.1], [P.z, P.z + P.d]], [[P.x, P.x + P.w], [P.z - 0.1, P.z]], [[P.x, P.x + P.w], [P.z + P.d, P.z + P.d + 0.1]]] as [R, R][]) add("poolTile", box(x, [-1.35, -0.2], z));
  add("water", box([P.x, P.x + P.w], [-0.14, -0.12], [P.z, P.z + P.d]));

  // ---- the public block: reception, lobby, restaurant, kitchen. Its roof is the first-floor terrace.
  const B = H.block, E = B.x + B.w, cz = H.hall.cz;
  add("stone", box([B.x, E], [-0.2, 0], [B.z, B.z + B.d]));                                                // floor
  add("stone", box([B.x - 0.05, E], [fh - slab, fh], [B.z, B.z + B.d]));                                    // terrace slab
  add("earth", box([B.x, E], [0, fh], [B.z, B.z + 0.3]));                                                 // north wall
  add("earth", box([B.x, E], [0, fh], [B.z + B.d - 0.3, B.z + B.d]));                                     // south wall
  const eg = 1.6;                                                                                         // east wall with the entrance opening
  add("earth", box([E - 0.4, E], [0, fh + 0.9], [B.z + 0.3, cz - eg]));
  add("earth", box([E - 0.4, E], [0, fh + 0.9], [cz + eg, B.z + B.d - 0.3]));
  add("earth", box([E - 0.4, E], [2.9, fh + 0.9], [cz - eg, cz + eg]));
  add("glass", box([E - 0.25, E - 0.2], [0, 2.9], [cz - eg, cz + eg]));
  for (const z of [cz - eg, cz - eg / 2, cz, cz + eg / 2, cz + eg]) add("timber", box([E - 0.28, E - 0.17], [0, 2.9], [z - 0.04, z + 0.04]));
  add("timber", box([E - 0.28, E - 0.17], [2.85, 2.93], [cz - eg, cz + eg]));
  add("timber", box([E, E + 2.2], [3.0, 3.12], [cz - 2.0, cz + 2.0]));                                    // canopy
  for (const z of [cz - 1.9, cz + 1.9]) add("timber", box([E + 2.05, E + 2.15], [0, 3.0], [z - 0.06, z + 0.06]));
  // glazed wall of the restaurant towards the courtyard, with timber mullions
  const gz0 = B.z + H.lift.d, gz1 = B.z + B.d;
  add("glass", box([B.x, B.x + 0.05], [0, fh - slab - 0.05], [gz0, gz1]));
  for (let z = gz0; z <= gz1 + 1e-6; z += 2.0) add("timber", box([B.x - 0.03, B.x + 0.1], [0, fh - slab], [z - 0.04, z + 0.04]));
  add("timber", box([B.x - 0.03, B.x + 0.1], [fh - slab - 0.1, fh - slab], [gz0, gz1]));
  // terrace: parapet on the hall side, timber rail on the courtyard side, a pergola over half of it
  add("plaster", box([E - 0.3, E], [fh, fh + 0.9], [B.z, B.z + B.d]));
  for (let z = B.z + H.lift.d + 0.3; z <= B.z + B.d - 0.2; z += 1.1) add("timber", box([B.x - 0.05, B.x + 0.05], [fh, fh + 1.0], [z - 0.04, z + 0.04]));
  add("timber", box([B.x - 0.06, B.x + 0.06], [fh + 0.95, fh + 1.03], [B.z + H.lift.d, B.z + B.d]));
  for (const x of [B.x + 1.2, E - 1.2]) for (let z = B.z + 3.4; z <= B.z + B.d - 1.5; z += 4.6) add("timber", box([x - 0.08, x + 0.08], [fh, fh + 2.6], [z - 0.08, z + 0.08]));
  for (let z = B.z + 3.4; z <= B.z + B.d - 1.5; z += 4.6) add("timber", box([B.x + 0.9, E - 0.9], [fh + 2.6, fh + 2.72], [z - 0.07, z + 0.07]));
  for (let x = B.x + 1.0; x <= E - 1.0; x += 0.55) add("timber", box([x - 0.03, x + 0.03], [fh + 2.72, fh + 2.78], [B.z + 3.2, B.z + B.d - 1.3]));
  for (const [tx, tz] of [[B.x + 2.6, B.z + 6], [B.x + 4.4, B.z + 9], [B.x + 3.2, B.z + 12], [B.x + 5.2, B.z + 14.5]] as const) {   // standing tables on the terrace
    add("timberDark", box([tx - 0.05, tx + 0.05], [fh, fh + 1.05], [tz - 0.05, tz + 0.05]));
    add("deck", new THREE.CylinderGeometry(0.4, 0.4, 0.05, 20).translate(tx, fh + 1.08, tz));
  }
  // lift: a shaft of rammed earth that rises above the terrace, with a door on the courtyard side (ground) and one on the terrace side (first floor)
  const Lf = H.lift, lx1 = Lf.x + Lf.w, lz1 = Lf.z + Lf.d, top = fh + 3.1;
  add("earth", box([Lf.x, lx1], [0, top], [Lf.z, lz1]));
  add("timberDark", box([Lf.x - 0.15, lx1 + 0.15], [top, top + 0.15], [Lf.z - 0.15, lz1 + 0.15]));
  add("brass", box([Lf.x - 0.05, Lf.x + 0.01], [0, 2.2], [Lf.z + 0.7, Lf.z + 1.7]));
  add("brass", box([Lf.x + 0.7, Lf.x + 1.7], [fh, fh + 2.2], [lz1 - 0.01, lz1 + 0.05]));
  add("glow", box([Lf.x - 0.06, Lf.x - 0.03], [1.2, 1.35], [Lf.z + 1.8, Lf.z + 1.9]));
  add("glow", box([Lf.x + 1.8, Lf.x + 1.9], [fh + 1.2, fh + 1.35], [lz1 + 0.03, lz1 + 0.06]));

  // ---- two switchback stairs, one in each of two opposite courtyard corners
  H.stairs.forEach((st, idx) => {
    const dir = idx === 0 ? 1 : -1, entry = idx === 0 ? st.z : st.z + st.d, n = 10, riser = fh / 2 / n, tread = (st.d - 0.4) / n, half = st.w / 2;
    const zOf = (s: number) => entry + dir * s;
    const span = (a: number, b: number): R => (dir > 0 ? [zOf(a), zOf(b)] : [zOf(b), zOf(a)]);
    for (let k = 1; k <= n; k++) add("stone", box([st.x, st.x + half - 0.05], [0, k * riser], span((k - 1) * tread, k * tread)));
    add("stone", box([st.x, st.x + st.w], [0, fh / 2], span(n * tread, n * tread + 0.4)));
    for (let k = 1; k <= n; k++) add("stone", box([st.x + half + 0.05, st.x + st.w], [0, fh / 2 + k * riser], span(n * tread - k * tread, n * tread - (k - 1) * tread)));
    add("plaster", box([st.x + half - 0.05, st.x + half + 0.05], [0, fh], span(0, n * tread)));
  });

  // ---- covered link from the hotel entrance to the foot of the hall's stairs, with paving
  const Lk = H.link, xe = Lk.x + Lk.w;
  add("stone", box([Lk.x, xe], [-0.2, 0], [cz - 3, cz + 3]));
  add("timber", box([Lk.x, xe], [3.0, 3.15], [cz - 1.5, cz + 1.5]));
  for (let x = Lk.x + 0.5; x <= xe + 0.01; x += Math.max(1.5, Lk.w / 2)) for (const z of [cz - 1.4, cz + 1.4]) add("timber", box([x - 0.07, x + 0.07], [0, 3.0], [z - 0.07, z + 0.07]));

  // ---- courtyard planting, pergola, bar and tables
  const trees: [number, number][] = [[c.x + 1.1, c.z + c.d * 0.45], [c.x + c.w - 1.0, c.z + c.d * 0.3], [c.x + c.w - 1.0, c.z + c.d * 0.72], [c.x + 1.1, c.z + c.d * 0.82]];
  trees.forEach(([x, z], i) => {
    add("trunk", new THREE.CylinderGeometry(0.12, 0.17, 2.3, 8).translate(x, 1.15, z));
    const f = new THREE.IcosahedronGeometry(1.25 + (i % 2) * 0.2, 1); f.scale(1, 0.8, 1); f.translate(x, 3.2 + (i % 2) * 0.2, z); add("foliage", f);
  });
  const pe = c.x + c.w - 1.2;
  for (const z of [c.z + 11.5, c.z + 15.5, c.z + 19.5]) for (const x of [pe - 1.7, pe]) add("timber", box([x - 0.07, x + 0.07], [0, 2.7], [z - 0.07, z + 0.07]));
  for (const z of [c.z + 11.5, c.z + 15.5, c.z + 19.5]) add("timber", box([pe - 1.85, pe + 0.15], [2.7, 2.8], [z - 0.06, z + 0.06]));
  for (let z = c.z + 11.5; z <= c.z + 19.5; z += 0.55) add("timber", box([pe - 1.9, pe + 0.2], [2.8, 2.85], [z - 0.025, z + 0.025]));
  add("earth", box([c.x + c.w - 0.9, c.x + c.w], [0, 1.1], [c.z + 12, c.z + 15.5]));                          // poolside bar in rammed earth with a stone top
  add("stone", box([c.x + c.w - 1.0, c.x + c.w], [1.1, 1.17], [c.z + 11.9, c.z + 15.6]));
  for (const [tx, tz] of [[pe - 0.9, c.z + 17.2], [pe - 1.6, c.z + 18.6], [K.x + K.w / 2 - 1.4, K.z - 0.7], [K.x + K.w / 2 + 1.4, K.z - 0.9], [K.x + K.w / 2, K.z + K.d + 0.8]] as const) {
    add("timberDark", box([tx - 0.05, tx + 0.05], [0, 1.05], [tz - 0.05, tz + 0.05]));
    add("deck", new THREE.CylinderGeometry(0.4, 0.4, 0.05, 20).translate(tx, 1.08, tz));
  }
  for (const [bx, bz] of [[K.x - 0.2, K.z + 1], [K.x - 0.2, K.z + K.d - 1], [K.x + K.w + 0.2, K.z + 1], [K.x + K.w + 0.2, K.z + K.d - 1]] as const) {   // low bollard lights
    add("stone", new THREE.CylinderGeometry(0.08, 0.1, 0.5, 8).translate(bx, 0.25, bz));
    add("glow", new THREE.CylinderGeometry(0.07, 0.07, 0.08, 8).translate(bx, 0.54, bz));
  }

  // ---- site boundary line (brass strip on the ground)
  const bnd = 0.12;
  add("boundary", box([0, H.site.w], [0.005, 0.02], [0, bnd])); add("boundary", box([0, H.site.w], [0.005, 0.02], [D - bnd, D]));
  add("boundary", box([0, bnd], [0.005, 0.02], [0, D])); add("boundary", box([H.site.w - bnd, H.site.w], [0.005, 0.02], [0, D]));

  // ---- the guest room: third room of the north wing, on the ground floor. Wing coordinates: u along x, v along z (v = 0 at the outer wall).
  const u0 = show.x, u1 = show.x + show.w, uc = (u0 + u1) / 2, bv = 2.55;      // the bathroom is at the back, the bed-head wall (rammed earth) stands between
  const wall = fh - slab;
  add("timber", box([u0 + 0.15, u1 - 0.15], [0, 0.05], [bv + 0.3, rd]));                                      // timber floor of the bedroom
  add("stone", box([u0 + 0.15, u1 - 0.15], [0, 0.06], [back, bv + 0.3]));                                     // stone floor of the bathroom, one continuous material
  add("earth", box([u0 + 1.05, u1 - 0.15], [0, wall], [bv, bv + 0.3]));                                       // bed-head feature wall: bare rammed earth
  add("earth", box([u0 + 0.15, u0 + 1.05], [2.15, wall], [bv, bv + 0.3]));                                    // over the bathroom door
  const lin = (x: R, y: R, z: R) => add("tadelakt", box(x, y, z));
  lin([u0 + 0.15, u1 - 0.15], [0, 2.6], [back, back + 0.03]);                                                 // tadelakt in the wet zone
  lin([u0 + 0.15, u0 + 0.18], [0, 2.6], [back, bv]); lin([u1 - 0.18, u1 - 0.15], [0, 2.6], [back, bv]);
  lin([u0 + 1.05, u1 - 0.15], [0, 2.6], [bv - 0.03, bv]);
  for (const [x, z] of [[[u0 + 0.18, u0 + 0.22], [bv + 0.3, rd]], [[u1 - 0.22, u1 - 0.18], [bv + 0.3, rd]]] as [R, R][]) add("plaster", box(x, [0, wall], z));   // clay plaster in the bedroom
  add("plaster", box([u0 + 1.05, u1 - 0.15], [0, wall], [bv + 0.3, bv + 0.33]).translate(0, 0, 0)); // thin plaster return so the earth wall reads as a feature wall
  // shower: glass panel, rain head, linear drain
  add("glass", box([u1 - 1.45, u1 - 1.42], [0, 2.1], [back + 0.03, 1.7]));
  add("brass", new THREE.CylinderGeometry(0.14, 0.14, 0.03, 16).translate(u1 - 0.75, 2.45, 1.0));
  add("brass", box([u1 - 0.76, u1 - 0.74], [2.45, 2.6], [0.99, 1.01]));
  add("timberDark", box([u1 - 1.4, u1 - 0.2], [0.065, 0.075], [back + 0.04, back + 0.1]));
  add("glow", box([u1 - 1.0, u1 - 0.5], [1.2, 1.28], [back + 0.03, back + 0.045]));                           // recessed niche, softly lit
  // vanity: floating stone slab, one basin, wall mixer, mirror, stool and a plant
  add("stone", box([u0 + 0.2, u0 + 1.6], [0.78, 0.86], [back + 0.03, back + 0.55]));
  add("linen", new THREE.CylinderGeometry(0.2, 0.17, 0.08, 20).translate(u0 + 0.9, 0.9, back + 0.3));
  add("brass", box([u0 + 0.89, u0 + 0.91], [0.95, 1.1], [back + 0.04, back + 0.07]));
  add("glass", box([u0 + 0.3, u0 + 1.5], [1.15, 2.0], [back + 0.03, back + 0.05]));
  add("timber", box([u0 + 0.27, u0 + 1.53], [1.12, 1.15], [back + 0.03, back + 0.06])); add("timber", box([u0 + 0.27, u0 + 1.53], [2.0, 2.03], [back + 0.03, back + 0.06]));
  add("timber", box([u0 + 1.2, u0 + 1.55], [0, 0.42], [bv - 0.6, bv - 0.25]));
  add("trunk", new THREE.CylinderGeometry(0.1, 0.08, 0.25, 10).translate(u1 - 1.0, 0.125, 2.2));
  const lf = new THREE.IcosahedronGeometry(0.28, 1); lf.scale(1, 1.3, 1); lf.translate(u1 - 1.0, 0.62, 2.2); add("foliage", lf);
  add("glow", box([u0 + 0.18, u1 - 0.18], [2.55, 2.6], [back + 0.03, back + 0.08]));                          // warm indirect strip above the wet wall
  // bedroom: bed with headboard on the feature wall, bedside tables, rug, desk, wardrobe, plant
  const bz0 = bv + 0.3;
  add("timber", box([uc - 1.0, uc + 1.0], [0.18, 0.42], [bz0 + 0.12, bz0 + 2.25]));
  add("linen", box([uc - 0.96, uc + 0.96], [0.42, 0.68], [bz0 + 0.14, bz0 + 2.2]));
  add("linen", box([uc - 0.85, uc - 0.1], [0.68, 0.8], [bz0 + 0.16, bz0 + 0.55])); add("linen", box([uc + 0.1, uc + 0.85], [0.68, 0.8], [bz0 + 0.16, bz0 + 0.55]));
  add("tadelakt", box([uc - 0.96, uc + 0.96], [0.68, 0.72], [bz0 + 1.2, bz0 + 2.2]));                         // folded throw
  add("timber", box([uc - 1.15, uc + 1.15], [0.55, 1.3], [bz0 + 0.01, bz0 + 0.1]));                           // headboard panel
  for (const s of [-1, 1]) {
    add("timber", box([uc + s * 1.3 - 0.25, uc + s * 1.3 + 0.25], [0, 0.5], [bz0 + 0.05, bz0 + 0.5]));
    add("glow", new THREE.SphereGeometry(0.1, 12, 10).translate(uc + s * 1.3, 0.72, bz0 + 0.25));
    add("brass", new THREE.CylinderGeometry(0.015, 0.015, 0.2, 6).translate(uc + s * 1.3, 0.6, bz0 + 0.25));
  }
  add("rug", box([uc - 1.7, uc + 1.7], [0.05, 0.065], [bz0 + 0.3, bz0 + 3.1]));
  add("timber", box([u0 + 0.2, u0 + 0.8], [0.7, 0.76], [rd - 1.5, rd - 0.35]));                               // desk and chair
  for (const [x, z] of [[u0 + 0.22, rd - 1.48], [u0 + 0.78, rd - 1.48], [u0 + 0.22, rd - 0.37], [u0 + 0.78, rd - 0.37]] as const) add("timber", box([x - 0.02, x + 0.02], [0, 0.7], [z - 0.02, z + 0.02]));
  add("timber", box([u0 + 0.95, u0 + 1.4], [0.42, 0.46], [rd - 1.2, rd - 0.75])); add("timber", box([u0 + 0.95, u0 + 1.4], [0.46, 0.95], [rd - 0.78, rd - 0.75]));
  add("timber", box([u1 - 0.8, u1 - 0.2], [0, 2.2], [bz0 + 0.3, bz0 + 1.7]));                                 // wardrobe
  add("trunk", new THREE.CylinderGeometry(0.12, 0.1, 0.3, 10).translate(u1 - 0.45, 0.15, rd - 0.45));
  const lf2 = new THREE.IcosahedronGeometry(0.34, 1); lf2.scale(1, 1.6, 1); lf2.translate(u1 - 0.45, 0.78, rd - 0.45); add("foliage", lf2);
  add("timber", box([u0 + 0.15, u1 - 0.15], [wall - 0.03, wall], [bz0, rd]));                                 // plank ceiling lining under the slab

  const earth = merge(L.earth ?? []); applyWorldUV(earth, tile);
  const out: HotelParts = {
    earth, plaster: merge(L.plaster ?? []), timber: merge(L.timber ?? []), timberDark: merge(L.timberDark ?? []), tile: merge(L.tile ?? []),
    stone: merge(L.stone ?? []), deck: merge(L.deck ?? []), tadelakt: merge(L.tadelakt ?? []), water: merge(L.water ?? []), poolTile: merge(L.poolTile ?? []),
    glass: merge(L.glass ?? []), brass: merge(L.brass ?? []), linen: merge(L.linen ?? []), leaf: merge(L.leaf ?? []), trunk: merge(L.trunk ?? []), foliage: merge(L.foliage ?? []),
    glow: merge(L.glow ?? []), boundary: merge(L.boundary ?? []), rug: merge(L.rug ?? []),
    courtLights: [[c.x + 1.5, 3.0, c.z + 2], [c.x + c.w - 1.5, 3.0, c.z + 2], [c.x + 1.5, 3.0, c.z + c.d - 2], [c.x + c.w - 1.5, 3.0, c.z + c.d - 2], [c.x + c.w / 2, 3.2, c.z + c.d / 2]],
    roomLight: [uc, 2.6, 4.2], height: H2 + 0.9,
  };
  return out;
}
