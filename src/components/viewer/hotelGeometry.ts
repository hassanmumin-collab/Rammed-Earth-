// Procedural concept model of the two-storey courtyard hotel (a hacienda). All sizes come from content/models/hotel.json and the layout code.
// World axes are the same as the plan: x east, y up, z south. The meeting hall (built by buildHall) is placed at the hall's own centre.
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { applyWorldUV } from "./earthMaterial";
import { buildPalm, buildTree, mergeTree, rng, treePit, type PalmGeo, type TreeGeo } from "./treeGeometry";
import type { HaciendaLayout, HotelDims, Rect } from "../../lib/hotelLayout";
import { bathroomShaft, gardenPlan, railGaps, showcaseRoom } from "../../lib/hotelLayout";
import { guestRoomPlan } from "../../lib/roomPlan";

type R = [number, number];
type Wing = "n" | "s" | "w";

const box = (x: R, y: R, z: R) => {
  const g = new THREE.BoxGeometry(Math.max(0.001, x[1] - x[0]), Math.max(0.001, y[1] - y[0]), Math.max(0.001, z[1] - z[0]));
  g.translate((x[0] + x[1]) / 2, (y[0] + y[1]) / 2, (z[0] + z[1]) / 2);
  return g;
};
/** A box with softly rounded edges, like real furniture and appliances. */
const rbox = (x: R, y: R, z: R, r: number) => {
  const w = Math.max(0.002, x[1] - x[0]), h = Math.max(0.002, y[1] - y[0]), d = Math.max(0.002, z[1] - z[0]);
  const g = new RoundedBoxGeometry(w, h, d, 3, Math.max(0.001, Math.min(r, w / 2.3, h / 2.3, d / 2.3)));
  g.translate((x[0] + x[1]) / 2, (y[0] + y[1]) / 2, (z[0] + z[1]) / 2);
  return g;
};
/** A bar (rail, pipe, sloping handrail) between two points. */
function bar(a: THREE.Vector3, b: THREE.Vector3, t: number, tz = t): THREE.BufferGeometry {
  const d = b.clone().sub(a), g = new THREE.BoxGeometry(d.length(), t, tz);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1, 0, 0), d.clone().normalize()));
  const m = a.clone().add(b).multiplyScalar(0.5); g.translate(m.x, m.y, m.z);
  return g;
}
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
  // the opening is cut into the outline from below, not as a hole: a hole that touches the ground leaves a face lying in the paving, which flickers
  const r = openW / 2, s = new THREE.Shape();
  s.moveTo(-bay / 2, 0); s.lineTo(-r, 0); s.lineTo(-r, spring); s.absarc(0, spring, r, Math.PI, 0, true); s.lineTo(r, 0); s.lineTo(bay / 2, 0);
  s.lineTo(bay / 2, h); s.lineTo(-bay / 2, h); s.lineTo(-bay / 2, 0);
  const g = new THREE.ExtrudeGeometry(s, { depth: thick, bevelEnabled: false, curveSegments: 14 });
  g.translate(0, 0, -thick / 2);
  return g;
}

export interface SlidingDoor { id: string; centre: [number, number, number]; dir: 1 | -1; travel: number; glass: THREE.BufferGeometry; frame: THREE.BufferGeometry; handle: THREE.BufferGeometry; axis?: "x" | "z"; radius?: number; yTol?: number; mat?: "timber" | "timberDark" | "brass" | "leaf"; swing?: { sign: 1 | -1; angle: number } }

export interface HotelParts {
  earth: THREE.BufferGeometry; plaster: THREE.BufferGeometry; timber: THREE.BufferGeometry; timberDark: THREE.BufferGeometry; tile: THREE.BufferGeometry;
  stone: THREE.BufferGeometry; stoneDark: THREE.BufferGeometry; deck: THREE.BufferGeometry; tadelakt: THREE.BufferGeometry; water: THREE.BufferGeometry; poolTile: THREE.BufferGeometry;
  glass: THREE.BufferGeometry; mirror: THREE.BufferGeometry; tv: THREE.BufferGeometry; curtain: THREE.BufferGeometry; brass: THREE.BufferGeometry; steel: THREE.BufferGeometry;
  linen: THREE.BufferGeometry; fabric: THREE.BufferGeometry; sofa: THREE.BufferGeometry; cushion: THREE.BufferGeometry; rug: THREE.BufferGeometry; leaf: THREE.BufferGeometry;
  trunk: THREE.BufferGeometry; foliage: THREE.BufferGeometry; glow: THREE.BufferGeometry; boundary: THREE.BufferGeometry; ceramic: THREE.BufferGeometry; shade: THREE.BufferGeometry; drape: THREE.BufferGeometry; tileW: THREE.BufferGeometry; tileD: THREE.BufferGeometry;
  art0: THREE.BufferGeometry; art1: THREE.BufferGeometry; art2: THREE.BufferGeometry; palmTrunk: THREE.BufferGeometry; doors: SlidingDoor[];
  bark: THREE.BufferGeometry; leaves: THREE.BufferGeometry; core: THREE.BufferGeometry; fronds: THREE.BufferGeometry;
  grass: THREE.BufferGeometry; soil: THREE.BufferGeometry; flowerA: THREE.BufferGeometry; flowerB: THREE.BufferGeometry; flowerC: THREE.BufferGeometry;
  /** Warm light points: the courtyard, the guest room, its bathroom, the lobby, the kitchen, the restaurant. */
  courtLights: [number, number, number][]; roomLights: [number, number, number][];
  /** the glass of the bathroom mirror: the viewer puts a live reflection here */
  vanityMirror: { u: [number, number]; y: [number, number]; v: number };
  height: number;
}

export function buildHotel(H: HaciendaLayout, dims: HotelDims, tile: number): HotelParts {
  const D = H.site.d, fh = dims.floor_height_m, rd = dims.room_depth_m, wd = H.wingDepth, slab = dims.slab_m, back = dims.back_wall_m;
  const front = 0.25, H2 = 2 * fh, yOut = H2 + 0.9, yIn = H2 + 0.25, wall = fh - slab;
  const L: Record<string, THREE.BufferGeometry[]> = {};
  const add = (k: string, g: THREE.BufferGeometry) => { (L[k] ??= []).push(g); };
  const bx = (k: string, x: R, y: R, z: R) => add(k, box(x, y, z));
  const rb = (k: string, x: R, y: R, z: R, r: number) => add(k, rbox(x, y, z, r));
  const T: TreeGeo = { bark: [], leaves: [], core: [] };
  const P2: PalmGeo = { trunk: [], fronds: [] };
  const doors: SlidingDoor[] = [];
  /** A sliding door panel: it stays shut until someone comes near, then slides open by `travel` metres in direction `dir`, along z (a door in a wall that runs north-south) or along x. */
  const slider = (id: string, cx0: number, cy0: number, cz0: number, w: number, h: number, dir: 1 | -1, travel: number, o: { axis?: "x" | "z"; solid?: boolean; mat?: "timber" | "brass" | "leaf"; radius?: number; pull?: boolean } = {}) => {
    const ax = o.axis ?? "z", L = (a: R, th: R) => (ax === "z" ? box(th, [0, 0], a) : box(a, [0, 0], th));
    const bxy = (a: R, y: R, th: R) => (ax === "z" ? box(th, y, a) : box(a, y, th));
    const hz = -dir * (w / 2 - 0.12), th: R = [-0.03, 0.03];
    void L;
    const fr = o.solid ? [bxy([-w / 2, w / 2], [-h / 2, h / 2], [-0.025, 0.025])]
      : [bxy([-w / 2, w / 2], [-h / 2, -h / 2 + 0.07], th), bxy([-w / 2, w / 2], [h / 2 - 0.07, h / 2], th), bxy([-w / 2, -w / 2 + 0.05], [-h / 2, h / 2], th), bxy([w / 2 - 0.05, w / 2], [-h / 2, h / 2], th)];
    const gl = o.solid ? new THREE.BufferGeometry() : bxy([-w / 2 + 0.05, w / 2 - 0.05], [-h / 2 + 0.07, h / 2 - 0.07], [-0.01, 0.01]);
    const hd = o.solid && !o.pull ? new THREE.BufferGeometry() : merge([bxy([hz - 0.012, hz + 0.012], [-0.45, 0.45], [0.03, 0.05]), bxy([hz - 0.012, hz + 0.012], [-0.45, 0.45], [-0.05, -0.03])]);
    doors.push({ id, centre: [cx0, cy0, cz0], dir, travel, glass: o.solid ? gl : merge([gl]), frame: merge(fr), handle: hd, axis: ax, mat: o.mat, radius: o.radius, yTol: o.radius ? 2.6 : undefined });
  };
  /** A hinged door that a person opens: the leaf turns on its hinge (`hx`,`hz`) when someone comes near, about a quarter turn, into the room on side `into`. `along` is the way the closed leaf runs from its hinge. */
  const hinged = (id: string, hx: number, hz: number, width: number, h: number, axis: "x" | "z", along: 1 | -1, into: 1 | -1, o: { y0?: number; radius?: number; mat?: "leaf" | "timber" } = {}) => {
    const t = 0.045, y0 = o.y0 ?? 0.02, a: R = along > 0 ? [0, width] : [-width, 0], p = along * (width - 0.09);
    const leaf = axis === "x" ? box(a, [y0, y0 + h], [-t / 2, t / 2]) : box([-t / 2, t / 2], [y0, y0 + h], a);
    const lever = (sd: number) => axis === "x" ? [box([p - 0.1, p + 0.01], [1.0, 1.03], [sd * (t / 2 + 0.035) - 0.012, sd * (t / 2 + 0.035) + 0.012]), box([p - 0.012, p + 0.012], [1.0, 1.03], [sd * (t / 2), sd * (t / 2 + 0.035)])] : [box([sd * (t / 2 + 0.035) - 0.012, sd * (t / 2 + 0.035) + 0.012], [1.0, 1.03], [p - 0.1, p + 0.01]), box([sd * (t / 2), sd * (t / 2 + 0.035)], [1.0, 1.03], [p - 0.012, p + 0.012])];
    doors.push({ id, centre: [hx, 0, hz], dir: 1, travel: 0, glass: new THREE.BufferGeometry(), frame: leaf, handle: merge([...lever(1), ...lever(-1)]), axis, mat: o.mat ?? "leaf", radius: o.radius ?? 2.6, swing: { sign: axis === "x" ? (-into * along as 1 | -1) : (into * along as 1 | -1), angle: 1.62 } });
  };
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
  // a newel post on each side of every opening in the balcony rail, so no rail ends in mid-air
  for (const wing of ["n", "s"] as Wing[]) for (const [a, b] of gapsOf(wing)) for (const u of [a, b]) wb(wing, "timber", u - 0.07, u + 0.07, wd - 0.3, wd - 0.12, fh, fh + 1.12);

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
        if (!(r === show && f === 0)) {                                                                 // the furnished room has a real door that slides open, built with the room
          wb(wing, "leaf", dA + 0.03, dB - 0.03, rd + 0.02, rd + 0.08, y0, y0 + 2.2);
          wb(wing, "brass", dB - 0.15, dB - 0.12, rd + 0.08, rd + 0.11, y0 + 1.0, y0 + 1.2);
        }
      }
      wb(wing, "earth", u0 - 0.002, u1 + 0.002, -0.012, back, fh - slab - 0.01, fh + 0.01); wb(wing, "earth", u0 - 0.002, u1 + 0.002, -0.012, back, H2 - slab - 0.01, H2 + 0.55);   // floor band and eaves band stand 12 mm proud and lap the joints, so no seam shows between the wall pieces
      wb(wing, "stone", u0, u1, rd, wd, -0.2, 0);                                                     // paving of the ground gallery
      wb(wing, "timber", u0, u1, back + 0.005, wd, fh - slab + 0.004, fh);                                             // first-floor slab, also the balcony floor
      wb(wing, "timber", u0, u1, back + 0.005, wd, H2 - slab + 0.004, H2 - 0.004);                                               // first-floor ceiling, also the balcony soffit
      // ground-floor arcade
      const openW = Math.min(rw - 0.9, 3.2), g = arch(rw, fh - slab, 0.45, openW, 1.55);
      const pos = wing === "n" ? [uc, wd - 0.25] : wing === "s" ? [uc, D - (wd - 0.25)] : [wd - 0.25, uc];
      g.rotateY(wing === "n" ? 0 : wing === "s" ? Math.PI : Math.PI / 2); g.translate(pos[0]!, 0, pos[1]!);
      add("earth", g);
      // on the outer side of every room: a timber terrace with a slatted timber enclosure on the ground floor, a balcony with a railing on the first floor,
      // and on each a small table with two chairs. v < 0 is outside the outer wall.
      {
        const set = (yF: number, deep: number) => {                                                    // a table and two chairs, facing each other across it
          const tu = uc + 0.55, tv = -deep / 2 - 0.05;
          wb(wing, "timberDark", tu - 0.33, tu + 0.33, tv - 0.33, tv + 0.33, yF + 0.70, yF + 0.74);
          for (const [du, dv] of [[-0.28, -0.28], [0.28, -0.28], [-0.28, 0.28], [0.28, 0.28]] as const) wb(wing, "timberDark", tu + du - 0.02, tu + du + 0.02, tv + dv - 0.02, tv + dv + 0.02, yF, yF + 0.70);
          for (const s of [-1, 1]) {
            const cu = tu + s * 0.68;
            wb(wing, "timberDark", cu - 0.22, cu + 0.22, tv - 0.22, tv + 0.22, yF + 0.42, yF + 0.46);                         // seat
            wb(wing, "cushion", cu - 0.2, cu + 0.2, tv - 0.2, tv + 0.2, yF + 0.46, yF + 0.52);                                 // seat pad
            const bu = cu + s * 0.2;
            wb(wing, "timberDark", bu - 0.02 * (s > 0 ? 0 : 1), bu + 0.02 * (s > 0 ? 1 : 0), tv - 0.22, tv + 0.22, yF + 0.46, yF + 0.88);   // back
            for (const [du, dv] of [[-0.19, -0.19], [0.19, -0.19], [-0.19, 0.19], [0.19, 0.19]] as const) wb(wing, "timberDark", cu + du - 0.018, cu + du + 0.018, tv + dv - 0.018, tv + dv + 0.018, yF, yF + 0.42);
          }
        };
        // ground floor: a raised timber deck, enclosed by a slatted timber screen on the outer side and full-height privacy screens between neighbours
        const gd = 2.0;
        wb(wing, "timber", u0 + 0.02, u1 - 0.02, -gd, -0.01, 0, 0.12);
        for (let v = -gd + 0.1; v < -0.05; v += 0.16) wb(wing, "timberDark", u0 + 0.02, u1 - 0.02, v - 0.006, v + 0.006, 0.12, 0.125);   // board joints
        for (let u = u0 + 0.1; u < u1 - 0.05; u += 0.13) wb(wing, "timber", u - 0.025, u + 0.025, -gd + 0.02, -gd + 0.07, 0.12, 1.25);   // outer slats
        wb(wing, "timber", u0 + 0.02, u1 - 0.02, -gd, -gd + 0.09, 1.25, 1.31);
        for (const su of [u0 + 0.04, u1 - 0.04]) {
          wb(wing, "timber", su - 0.05, su + 0.05, -gd, -gd + 0.1, 0.12, 1.85);
          for (let y = 0.25; y < 1.8; y += 0.14) wb(wing, "timber", su - 0.02, su + 0.02, -gd + 0.1, -0.02, y, y + 0.08);       // privacy screen
        }
        set(0.12, gd);
        // first floor: a timber balcony with a railing of posts, a handrail and balusters
        const bd = 1.4, yB = fh;
        wb(wing, "timber", u0 + 0.05, u1 - 0.05, -bd, -0.01, yB - 0.16, yB);
        for (let u = u0 + 0.12; u < u1 - 0.08; u += 0.12) wb(wing, "timber", u - 0.015, u + 0.015, -bd + 0.04, -bd + 0.07, yB, yB + 1.0);
        for (const su of [u0 + 0.07, u1 - 0.07]) {
          wb(wing, "timber", su - 0.04, su + 0.04, -bd, -bd + 0.08, yB, yB + 1.06);
          for (let v = -bd + 0.15; v < -0.08; v += 0.12) wb(wing, "timber", su - 0.015, su + 0.015, v - 0.015, v + 0.015, yB, yB + 1.0);
          wb(wing, "timber", su - 0.03, su + 0.03, -bd, -0.02, yB + 1.0, yB + 1.06);
        }
        wb(wing, "timber", u0 + 0.05, u1 - 0.05, -bd, -bd + 0.1, yB + 1.0, yB + 1.06);
        set(yB, bd);
      }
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
    const ends: R = wing === "w" ? [uStart + 0.74, uEnd - 0.74] : [uStart - 0.3, uEnd + 0.3];
    add("tile", prism(mapFor(wing), roofPoly, ends[0], ends[1]));
    add("timberDark", prism(mapFor(wing), [[wd + 0.66, yIn - 0.02], [wd + 0.73, yIn + 0.01], [wd + 0.73, yIn - 0.3], [wd + 0.66, yIn - 0.3]], ends[0], ends[1]));   // fascia board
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
  for (const z of [cz - eg, cz + eg]) bx("timber", [E - 0.4, E - 0.0], [0, 2.9], [z - 0.05, z + 0.05]);   // door frame
  bx("timber", [E - 0.4, E], [2.9, 2.98], [cz - eg, cz + eg]); bx("stone", [E - 0.45, E + 0.05], [0, 0.015], [cz - eg, cz + eg]);   // header and threshold
  bx("timber", [E - 0.46, E - 0.34], [2.9, 3.0], [cz - eg, cz + eg]);                                                                // track housing
  slider("entrance-left", E - 0.52, 1.45, cz - eg / 2 - 0.03, eg - 0.1, 2.9, -1, eg - 0.05); slider("entrance-right", E - 0.58, 1.45, cz + eg / 2 + 0.03, eg - 0.1, 2.9, 1, eg - 0.05);   // sliding doors, one each side, sliding behind the wall
  bx("timber", [E, E + 2.2], [3.0, 3.12], [cz - 2.0, cz + 2.0]);                                             // canopy
  for (const z of [cz - 1.9, cz + 1.9]) bx("timber", [E + 2.05, E + 2.15], [0, 3.0], [z - 0.06, z + 0.06]);
  // west wall towards the courtyard: solid at the lift, service and kitchen; glass at the lobby
  bx("plaster", [B.x, B.x + 0.25], [0, wall], [Kt.z, Kt.z + Kt.d - 1.4]); bx("plaster", [B.x, B.x + 0.25], [0, wall], [Kt.z + Kt.d - 0.3, Kt.z + Kt.d]); bx("plaster", [B.x, B.x + 0.25], [2.2, wall], [Kt.z + Kt.d - 1.4, Kt.z + Kt.d - 0.3]);
  hinged("kitchen-service", B.x + 0.13, Kt.z + Kt.d - 0.85 + 0.51, 1.02, 2.18, "z", -1, -1, { radius: 0 });   // nobody goes through it on the tour, so it stays shut;   // kitchen service door onto the courtyard: opens outwards on a hinge
  const bay0 = Lb.z + 6.0, bay1 = Lb.z + 8.0, zEnd = Lb.z + Lb.d - 0.3;                                               // the bay between these mullions is the glass door to the courtyard
  bx("glass", [B.x, B.x + 0.05], [0, wall - 0.05], [Lb.z, bay0]); bx("glass", [B.x, B.x + 0.05], [0, wall - 0.05], [bay1, zEnd]);
  for (let z = Lb.z; z <= zEnd + 1e-6; z += 2.0) bx("timber", [B.x - 0.03, B.x + 0.1], [0, wall], [z - 0.04, z + 0.04]);
  bx("timber", [B.x - 0.03, B.x + 0.1], [wall - 0.1, wall], [Lb.z, zEnd]); bx("stone", [B.x - 0.1, B.x + 0.12], [0, 0.015], [bay0, bay1]);
  slider("courtyard", B.x + 0.14, 1.45, (bay0 + bay1) / 2, bay1 - bay0 - 0.1, 2.9, 1, bay1 - bay0 - 0.05);         // slides open along the inside of the fixed glass
  // partitions inside: service | kitchen | lobby, with a staff door from the lobby into the kitchen
  bx("plaster", [Sv.x, E - 0.4], [0, wall], [Kt.z - 0.1, Kt.z + 0.1]);
  const kd0 = Kt.x + 0.5, kd1 = Kt.x + 1.6;
  bx("plaster", [Kt.x, kd0], [0, wall], [Lb.z - 0.1, Lb.z + 0.1]); bx("plaster", [kd0, kd1], [2.2, wall], [Lb.z - 0.1, Lb.z + 0.1]); bx("plaster", [kd1, E - 0.4], [0, wall], [Lb.z - 0.1, Lb.z + 0.1]);
  hinged("kitchen-staff", kd0 + 0.03, Lb.z, kd1 - kd0 - 0.06, 2.18, "x", 1, -1, { radius: 2.6 });   // staff door from the lobby into the kitchen: a person pushes it open into the kitchen
  // ---- lift: a shaft of rammed earth, with a door on the courtyard side (ground) and one on the restaurant terrace (first floor)
  const lx1 = Lf.x + Lf.w, lz1 = Lf.z + Lf.d, top = fh + 3.1;
  bx("earth", [Lf.x, lx1], [0, top], [Lf.z, lz1]);
  bx("timberDark", [Lf.x - 0.15, lx1 + 0.15], [top, top + 0.15], [Lf.z - 0.15, lz1 + 0.15]);
  for (const [k, sg] of [["left", -1], ["right", 1]] as const) {                                       // lift doors: two brass panels on each landing, sliding apart
    slider(`lift-ground-${k}`, Lf.x - 0.03, 1.1, Lf.z + 1.2 + sg * 0.25, 0.5, 2.2, sg, 0.5, { axis: "z", solid: true, mat: "brass", radius: 0 });
    slider(`lift-upper-${k}`, Lf.x + 1.2 + sg * 0.25, fh + 1.1, lz1 + 0.03, 0.5, 2.2, sg, 0.5, { axis: "x", solid: true, mat: "brass", radius: 0 });
  }
  bx("glow", [Lf.x - 0.06, Lf.x - 0.03], [1.2, 1.35], [Lf.z + 1.8, Lf.z + 1.9]); bx("glow", [Lf.x + 1.8, Lf.x + 1.9], [fh + 1.2, fh + 1.35], [lz1 + 0.03, lz1 + 0.06]);

  // ---- helpers: oriented furniture, framed art, plants. Local axes: a runs out from the back of the piece (or the wall), b along it. facing: E, W, N or S.
  type Face = "E" | "W" | "N" | "S";
  const place = (cx0: number, cz0: number, face: Face) => (k: string, a0: number, a1: number, b0: number, b1: number, y0: number, y1: number, r = 0) => {
    const pt = (a: number, b: number): [number, number] => face === "E" ? [cx0 + a, cz0 + b] : face === "W" ? [cx0 - a, cz0 - b] : face === "N" ? [cx0 + b, cz0 - a] : [cx0 - b, cz0 + a];
    const p = pt(a0, b0), q = pt(a1, b1), x: R = [Math.min(p[0], q[0]), Math.max(p[0], q[0])], z: R = [Math.min(p[1], q[1]), Math.max(p[1], q[1])];
    if (r > 0) rb(k, x, [y0, y1], z, r); else bx(k, x, [y0, y1], z);
  };
  /** A framed painting on a wall: timber frame, cream mat, and a canvas with a painted picture. `face` is the way the picture looks. */
  const art = (k: "art0" | "art1" | "art2", cx0: number, cy0: number, cz0: number, w: number, h: number, face: Face) => {
    const p = place(cx0, cz0, face);
    p("timber", 0, 0.045, -w / 2 - 0.05, w / 2 + 0.05, cy0 - h / 2 - 0.05, cy0 + h / 2 + 0.05, 0.006);
    p("linen", 0.045, 0.05, -w / 2, w / 2, cy0 - h / 2, cy0 + h / 2);
    const g = new THREE.PlaneGeometry(w - 0.16, h - 0.16);
    g.rotateY(face === "E" ? Math.PI / 2 : face === "W" ? -Math.PI / 2 : face === "N" ? Math.PI : 0);
    const off = 0.054, o = face === "E" ? [off, 0] : face === "W" ? [-off, 0] : face === "N" ? [0, -off] : [0, off];
    g.translate(cx0 + o[0]!, cy0, cz0 + o[1]!); add(k, g);
  };
  /** A cloth hung in folds: a strip with a wave along its width. */
  const cloth = (k: string, x0: number, x1: number, y0: number, y1: number, zc: number, amp: number, waves: number, alongX = true) => {
    const seg = 28, g = new THREE.PlaneGeometry(1, 1, seg, 1), pos = g.attributes.position!;
    for (let i = 0; i < pos.count; i++) { const u = pos.getX(i) + 0.5, wave = Math.sin(u * waves * Math.PI * 2) * amp; pos.setXYZ(i, alongX ? x0 + u * (x1 - x0) : zc + wave, y0 + (pos.getY(i) + 0.5) * (y1 - y0), alongX ? zc + wave : x0 + u * (x1 - x0)); }
    g.computeVertexNormals(); add(k, g);
  };
  const plant = (x: number, z: number, y0: number, h: number, spread = 0.55) => {                  // a potted indoor tree: leaf cards on branching stems in a glazed pot
    add("ceramic", new THREE.LatheGeometry([[0, 0], [0.16, 0], [0.21, 0.1], [0.25, 0.36], [0.235, 0.4], [0.2, 0.39], [0.19, 0.37]].map(([a, b]) => new THREE.Vector2(a, b)), 22).translate(x, y0, z));
    add("soil", new THREE.CylinderGeometry(0.19, 0.19, 0.03, 16).translate(x, y0 + 0.36, z));
    buildTree({ x, z, y: y0 + 0.37, height: h, spread, trunkR: 0.022 + h * 0.008, leaves: 120, leafSize: 0.3, seed: Math.floor(x * 131 + z * 71 + y0 * 11), lean: 0.2 }, T);
  };
  const lamp = (x: number, y0: number, z: number, h = 0.55, shadeR = 0.15) => {                        // table lamp: brass base and stem, a pleated shade that glows
    add("brass", new THREE.CylinderGeometry(0.05, 0.065, 0.04, 14).translate(x, y0 + 0.02, z));
    add("brass", new THREE.CylinderGeometry(0.012, 0.012, h * 0.7, 8).translate(x, y0 + 0.04 + h * 0.35, z));
    add("brass", new THREE.SphereGeometry(0.04, 12, 10).translate(x, y0 + 0.04 + h * 0.2, z));
    add("shade", new THREE.CylinderGeometry(shadeR * 0.65, shadeR, 0.2, 24, 1, true).translate(x, y0 + h * 0.84, z));
    add("glow", new THREE.SphereGeometry(0.045, 10, 8).translate(x, y0 + h * 0.8, z));
  };
  const sofa = (cx0: number, cz0: number, face: Face, len: number, mat = "sofa") => {                // leather sofa: base, legs, arms, separate seat and back cushions with piping, scatter cushions
    const p = place(cx0, cz0, face), h = len / 2, n = Math.max(2, Math.round(len / 0.85)), w = (len - 0.4) / n;
    p(mat, -0.46, 0.4, -h, h, 0.15, 0.32, 0.04);
    p(mat, -0.46, -0.22, -h, h, 0.32, 0.88, 0.1);
    for (const sg of [-1, 1]) p(mat, -0.46, 0.42, sg > 0 ? h - 0.2 : -h, sg > 0 ? h : -h + 0.2, 0.32, 0.62, 0.09);
    for (let i = 0; i < n; i++) {
      const b0 = -h + 0.2 + i * w + 0.01, b1 = b0 + w - 0.02;
      p(mat, -0.2, 0.38, b0, b1, 0.32, 0.48, 0.07);                                                  // seat cushion
      p(mat, -0.3, -0.08, b0, b1, 0.48, 0.84, 0.08);                                                 // back cushion
    }
    for (const [a, b] of [[-0.4, -h + 0.1], [0.34, -h + 0.1], [-0.4, h - 0.1], [0.34, h - 0.1]] as const) p("brass", a, a + 0.04, b, b + 0.04, 0, 0.15);
    p("cushion", -0.22, -0.02, -h + 0.28, -h + 0.7, 0.5, 0.82, 0.08); p("cushion", -0.22, -0.02, h - 0.7, h - 0.28, 0.5, 0.82, 0.08);
  };
  const arm = (x: number, z: number, f: Face, mat = "fabric") => {                                 // armchair on four wooden legs
    const p = place(x, z, f);
    p(mat, -0.42, 0.42, -0.42, 0.42, 0.22, 0.4, 0.05); p(mat, -0.42, -0.22, -0.42, 0.42, 0.4, 0.88, 0.1);
    for (const sg of [-1, 1]) p(mat, -0.42, 0.4, sg > 0 ? 0.3 : -0.42, sg > 0 ? 0.42 : -0.3, 0.4, 0.6, 0.07);
    p("cushion", -0.2, 0.38, -0.3, 0.3, 0.4, 0.52, 0.07); p("cushion", -0.28, -0.18, -0.24, 0.24, 0.52, 0.8, 0.07);
    for (const [a, b] of [[-0.38, -0.38], [0.34, -0.38], [-0.38, 0.34], [0.34, 0.34]] as const) p("timberDark", a, a + 0.04, b, b + 0.04, 0, 0.22);
  };

  // ---- lobby: polished stone floor with a dark border; front desk in marble with a timber slat wall and brass sign behind it; a lounge on a woven rug
  const lx0 = Lb.x + 0.1, lx1b = E - 0.5, lzN = Lb.z + 0.1, lzS = Lb.z + Lb.d - 0.4;
  for (const [x, z] of [[[lx0, lx1b], [lzN, lzN + 0.1]], [[lx0, lx1b], [lzS - 0.1, lzS]], [[lx0, lx0 + 0.1], [lzN + 0.1, lzS - 0.1]], [[lx1b - 0.1, lx1b], [lzN + 0.1, lzS - 0.1]]] as [R, R][]) bx("stoneDark", x, [0, 0.03], z);   // the dark border is a frame round the stone, not a slab under it
  bx("stone", [lx0 + 0.1, lx1b - 0.1], [0, 0.03], [lzN + 0.1, lzS - 0.1]);
  const dx0 = Lb.x + 2.4, dx1 = Lb.x + 6.4, dz0 = Lb.z + 0.55;
  rb("stone", [dx0, dx1], [0.04, 1.04], [dz0, dz0 + 0.8], 0.025); rb("stoneDark", [dx0 - 0.07, dx1 + 0.07], [1.04, 1.1], [dz0 - 0.06, dz0 + 0.95], 0.02);
  rb("stone", [dx0, dx0 + 0.8], [0.04, 1.04], [dz0 + 0.8, dz0 + 1.7], 0.025); rb("stoneDark", [dx0 - 0.07, dx0 + 0.87], [1.04, 1.1], [dz0 + 0.75, dz0 + 1.76], 0.02);
  for (const y of [0.1, 0.52]) bx("brass", [dx0 + 0.05, dx1 - 0.05], [y, y + 0.015], [dz0 + 0.8, dz0 + 0.815]);
  bx("glow", [dx0 + 0.1, dx1 - 0.1], [0.05, 0.075], [dz0 + 0.8, dz0 + 0.82]);
  for (const x of [dx0 + 1.0, dx0 + 2.7]) {                                                              // two monitors, keyboards, and a call bell and an orchid on the desk
    rb("steel", [x + 0.17, x + 0.33], [1.1, 1.115], [dz0 + 0.3, dz0 + 0.46], 0.01); bx("steel", [x + 0.23, x + 0.27], [1.115, 1.3], [dz0 + 0.37, dz0 + 0.41]);
    rb("tv", [x, x + 0.5], [1.3, 1.62], [dz0 + 0.35, dz0 + 0.38], 0.012); rb("tv", [x + 0.05, x + 0.45], [1.1, 1.116], [dz0 + 0.5, dz0 + 0.64], 0.008);
  }
  add("brass", new THREE.SphereGeometry(0.05, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2).translate(dx0 + 3.5, 1.1, dz0 + 0.62));
  add("ceramic", new THREE.CylinderGeometry(0.05, 0.04, 0.18, 14).translate(dx0 + 0.3, 1.19, dz0 + 0.6));
  for (let k = 0; k < 5; k++) { bx("trunk", [dx0 + 0.3 - 0.004 + k * 0.01, dx0 + 0.3 + 0.004 + k * 0.01], [1.28, 1.52], [dz0 + 0.6 - 0.004, dz0 + 0.6 + 0.004]); add("linen", new THREE.SphereGeometry(0.03, 8, 6).translate(dx0 + 0.3 + (k - 2) * 0.035, 1.5 + (k % 2) * 0.04, dz0 + 0.6)); }
  for (let x = dx0 - 0.2; x <= dx1 + 0.4; x += 0.2) rb("timber", [x, x + 0.1], [0.15, 2.9], [Lb.z + 0.1, Lb.z + 0.2], 0.008);
  rb("brass", [dx0 + 0.9, dx1 - 0.9], [2.2, 2.45], [Lb.z + 0.2, Lb.z + 0.24], 0.01);
  for (const x of [dx0 + 0.8, dx0 + 2.0, dx0 + 3.2]) { bx("brass", [x - 0.005, x + 0.005], [1.95, 3.0], [dz0 + 0.4, dz0 + 0.41]); add("glow", new THREE.SphereGeometry(0.14, 18, 12).translate(x, 1.85, dz0 + 0.4)); add("brass", new THREE.CylinderGeometry(0.04, 0.05, 0.05, 12).translate(x, 2.0, dz0 + 0.4)); }
  const lcx = Lb.x + 3.4, lcz = Lb.z + 10.2;
  bx("rug", [lcx - 2.6, lcx + 2.6], [0.036, 0.052], [lcz - 2.2, lcz + 2.2]);
  sofa(lcx - 1.9, lcz, "E", 2.4); sofa(lcx + 1.9, lcz, "W", 2.4);
  rb("stone", [lcx - 0.7, lcx + 0.7], [0.34, 0.39], [lcz - 0.5, lcz + 0.5], 0.015);                        // marble coffee table on brass legs, with books and a vase
  for (const [dx, dz] of [[-0.62, -0.42], [0.58, -0.42], [-0.62, 0.38], [0.58, 0.38]] as const) bx("brass", [lcx + dx, lcx + dx + 0.04], [0, 0.34], [lcz + dz, lcz + dz + 0.04]);
  rb("fabric", [lcx - 0.4, lcx - 0.05], [0.39, 0.42], [lcz - 0.2, lcz + 0.15], 0.005); rb("cushion", [lcx - 0.38, lcx - 0.07], [0.42, 0.45], [lcz - 0.17, lcz + 0.12], 0.005);
  add("ceramic", new THREE.LatheGeometry([[0, 0], [0.06, 0], [0.09, 0.1], [0.05, 0.22], [0.04, 0.26]].map(([a, b]) => new THREE.Vector2(a, b)), 14).translate(lcx + 0.35, 0.39, lcz));
  arm(lcx - 0.7, lcz + 2.1, "N"); arm(lcx + 0.7, lcz + 2.1, "N");
  for (const [x, z] of [[lcx - 1.9, lcz - 1.7], [lcx + 1.9, lcz + 1.7]] as const) {                         // side tables with lamps
    add("brass", new THREE.CylinderGeometry(0.24, 0.24, 0.03, 20).translate(x, 0.5, z)); add("brass", new THREE.CylinderGeometry(0.02, 0.02, 0.5, 8).translate(x, 0.25, z)); add("brass", new THREE.CylinderGeometry(0.12, 0.14, 0.02, 14).translate(x, 0.01, z));
    lamp(x, 0.515, z, 0.5, 0.14);
  }
  plant(lx1b - 0.5, lzS - 0.5, 0, 1.9, 0.6); plant(lx0 + 0.5, lzS - 0.5, 0, 1.6, 0.55); plant(lx1b - 0.5, cz + 2.4, 0, 1.5, 0.5);
  for (const [x, z] of [[lcx - 1.2, lcz - 1.2], [lcx + 1.2, lcz + 1.2], [lcx + 1.2, lcz - 1.2], [lcx - 1.2, lcz + 1.2]] as const) { bx("brass", [x - 0.006, x + 0.006], [2.0, 3.1], [z - 0.006, z + 0.006]); add("glow", new THREE.SphereGeometry(0.12, 16, 12).translate(x, 1.95, z)); add("brass", new THREE.CylinderGeometry(0.035, 0.045, 0.05, 12).translate(x, 2.08, z)); }
  art("art1", lcx + 0.8, 1.85, lzS - 0.02, 2.6, 1.3, "N");                                                // a large painting on the south wall
  art("art2", E - 0.46, 1.8, Lb.z + 12.4, 1.5, 1.0, "W");

  // ---- kitchen: tiled walls and floor, cold room, cooking island with burners and a hood, wall ovens, sinks with taps, a prep table, shelves, hanging pots
  const kx0 = Kt.x + 0.3, kx1 = E - 0.45, kz0 = Kt.z + 0.2, kz1 = Kt.z + Kt.d - 0.2;
  bx("tileD", [kx0, kx1], [0, 0.02], [kz0, kz1]);
  bx("tileW", [B.x + 0.25, B.x + 0.28], [0, 2.4], [kz0 - 0.1, kz1 + 0.1]); bx("tileW", [B.x + 0.28, kx1], [0, 2.4], [Kt.z + 0.1, Kt.z + 0.13]); bx("tileW", [E - 0.43, E - 0.4], [0, 2.4], [kz0 - 0.1, kz1 + 0.1]);
  bx("tileW", [B.x + 0.28, kd0], [0, 2.4], [Lb.z - 0.13, Lb.z - 0.1]); bx("tileW", [kd1, kx1], [0, 2.4], [Lb.z - 0.13, Lb.z - 0.1]);
  const steelPanel = (x: R, y: R, z: R, r = 0.015) => rb("steel", x, y, z, r);
  steelPanel([kx1 - 2.0, kx1], [0.02, 2.3], [kz0, kz0 + 2.4], 0.02);                                      // walk-in cold room: door with lever handle and hinges, seams between panels
  rb("steel", [kx1 - 2.07, kx1 - 2.0], [0.05, 2.05], [kz0 + 0.25, kz0 + 1.35], 0.012); bx("brass", [kx1 - 2.12, kx1 - 2.07], [0.95, 1.55], [kz0 + 1.2, kz0 + 1.26]); for (const y of [0.25, 1.8]) bx("brass", [kx1 - 2.09, kx1 - 2.0], [y, y + 0.1], [kz0 + 0.25, kz0 + 0.3]);
  for (const z of [kz0 + 0.8, kz0 + 1.6, kz0 + 2.0]) bx("stoneDark", [kx1 - 2.003, kx1 - 2.0], [0.05, 2.25], [z, z + 0.008]);
  bx("tv", [kx1 - 2.075, kx1 - 2.07], [1.6, 1.78], [kz0 + 0.5, kz0 + 0.8]);                                // temperature display
  const ix0 = kx0 + 2.0, ix1 = ix0 + 2.6, iz0 = kz0 + 2.9, iz1 = iz0 + 1.3;
  steelPanel([ix0, ix1], [0.04, 0.88], [iz0, iz1], 0.012); steelPanel([ix0 - 0.02, ix1 + 0.02], [0.88, 0.93], [iz0 - 0.02, iz1 + 0.02], 0.01);   // island
  rb("tv", [ix0 + 0.15, ix1 - 0.15], [0.93, 0.945], [iz0 + 0.12, iz1 - 0.12], 0.004);                  // black glass cooktop
  for (let k = 0; k < 4; k++) {
    const bxx = ix0 + 0.45 + k * 0.57, bzz = iz0 + 0.65;
    add("stoneDark", new THREE.TorusGeometry(0.1, 0.016, 8, 24).rotateX(Math.PI / 2).translate(bxx, 0.957, bzz)); add("steel", new THREE.CylinderGeometry(0.055, 0.055, 0.02, 16).translate(bxx, 0.955, bzz));
    bx("stoneDark", [bxx - 0.14, bxx + 0.14], [0.99, 0.998], [bzz - 0.006, bzz + 0.006]); bx("stoneDark", [bxx - 0.006, bxx + 0.006], [0.99, 0.998], [bzz - 0.14, bzz + 0.14]);
    for (const [dx, dz] of [[-0.12, -0.12], [0.12, -0.12], [-0.12, 0.12], [0.12, 0.12]] as const) bx("stoneDark", [bxx + dx - 0.006, bxx + dx + 0.006], [0.945, 0.99], [bzz + dz - 0.006, bzz + dz + 0.006]);
  }
  for (let k = 0; k < 6; k++) add("stoneDark", new THREE.CylinderGeometry(0.024, 0.024, 0.035, 12).rotateX(Math.PI / 2).translate(ix0 + 0.3 + k * 0.4, 0.78, iz1 + 0.02));   // knobs
  for (const dxx of [ix0 + 0.2, ix0 + 1.45]) { rb("tv", [dxx, dxx + 0.95], [0.12, 0.6], [iz1, iz1 + 0.012], 0.01); rb("steel", [dxx + 0.03, dxx + 0.92], [0.64, 0.66], [iz1 + 0.035, iz1 + 0.05], 0.008); }   // two oven doors with glass and handle bars
  for (const x of [ix0 + 1.3, ix0 + 1.35]) bx("stoneDark", [x, x + 0.006], [0.05, 0.86], [iz1, iz1 + 0.004]);
  { const hood = new THREE.CylinderGeometry(0.64, 1.84, 0.55, 4, 1); hood.rotateY(Math.PI / 4); hood.scale(1, 1, 0.5); hood.translate((ix0 + ix1) / 2, 2.55, (iz0 + iz1) / 2); add("steel", hood); }
  rb("steel", [(ix0 + ix1) / 2 - 0.4, (ix0 + ix1) / 2 + 0.4], [2.8, 3.1], [(iz0 + iz1) / 2 - 0.22, (iz0 + iz1) / 2 + 0.22], 0.01);
  bx("glow", [ix0 + 0.3, ix1 - 0.3], [2.27, 2.285], [iz0 + 0.3, iz1 - 0.3]);
  steelPanel([kx0, kx0 + 0.7], [0.04, 0.88], [kz0, kz1 - 1.6], 0.012); steelPanel([kx0, kx0 + 0.72], [0.88, 0.92], [kz0, kz1 - 1.6], 0.01);   // west run of counters
  for (let z = kz0 + 0.55; z < kz1 - 1.9; z += 0.6) { bx("stoneDark", [kx0 + 0.7, kx0 + 0.704], [0.1, 0.84], [z, z + 0.006]); bx("brass", [kx0 + 0.704, kx0 + 0.73], [0.7, 0.714], [z + 0.1, z + 0.4]); }
  for (const zA of [kz0 + 0.1, kz0 + 1.1]) { rb("steel", [kx0, kx0 + 0.65], [0.92, 2.1], [zA + 0.0, zA + 0.9], 0.02); rb("tv", [kx0 + 0.65, kx0 + 0.664], [1.1, 1.7], [zA + 0.1, zA + 0.8], 0.01); bx("steel", [kx0 + 0.664, kx0 + 0.69], [1.74, 1.76], [zA + 0.12, zA + 0.78]); rb("tv", [kx0 + 0.65, kx0 + 0.658], [1.82, 1.92], [zA + 0.2, zA + 0.7], 0.005); }
  for (const y of [1.45, 1.9]) bx("steel", [kx0, kx0 + 0.3], [y, y + 0.025], [kz0 + 2.2, kz1 - 1.8]);          // shelves with plates, bowls and jars
  for (let k = 0; k < 4; k++) { add("ceramic", new THREE.CylinderGeometry(0.1, 0.1, 0.02 * (3 + k), 18).translate(kx0 + 0.15, 1.475 + 0.01 * (3 + k), kz0 + 2.4 + k * 0.25)); }
  for (let k = 0; k < 3; k++) add("ceramic", new THREE.SphereGeometry(0.1, 14, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2).translate(kx0 + 0.15, 1.95 + 0.09, kz0 + 2.4 + k * 0.28));
  const sinkX0 = kx1 - 0.7, sz0 = iz0 - 0.2;                                                                // sink run with two basins and gooseneck taps
  const basins: R[] = [[sz0 + 0.55, sz0 + 1.2], [sz0 + 1.55, sz0 + 2.2]];
  steelPanel([sinkX0, kx1], [0.04, 0.88], [sz0, kz1], 0.012);
  const topY: R = [0.88, 0.92]; let zc = sz0;
  for (const [b0, b1] of basins) { rb("steel", [sinkX0, kx1], topY, [zc, b0], 0.006); zc = b1; rb("steel", [sinkX0, sinkX0 + 0.08], topY, [b0, b1], 0.006); rb("steel", [kx1 - 0.08, kx1], topY, [b0, b1], 0.006);
    bx("steel", [sinkX0 + 0.08, kx1 - 0.08], [0.62, 0.64], [b0, b1]); for (const [x, z] of [[[sinkX0 + 0.08, sinkX0 + 0.1], [b0, b1]], [[kx1 - 0.1, kx1 - 0.08], [b0, b1]], [[sinkX0 + 0.08, kx1 - 0.08], [b0, b0 + 0.02]], [[sinkX0 + 0.08, kx1 - 0.08], [b1 - 0.02, b1]]] as [R, R][]) bx("steel", x, [0.64, 0.9], z);
    const tz = (b0 + b1) / 2, curve = new THREE.CatmullRomCurve3([new THREE.Vector3(kx1 - 0.05, 0.92, tz), new THREE.Vector3(kx1 - 0.05, 1.3, tz), new THREE.Vector3(kx1 - 0.12, 1.42, tz), new THREE.Vector3(kx1 - 0.3, 1.36, tz), new THREE.Vector3(kx1 - 0.34, 1.26, tz)]);
    add("steel", new THREE.TubeGeometry(curve, 18, 0.016, 8)); add("brass", new THREE.CylinderGeometry(0.014, 0.014, 0.1, 8).translate(kx1 - 0.34, 1.2, tz)); }
  rb("steel", [sinkX0, kx1], topY, [zc, kz1], 0.006);
  rb("steel", [kx0 + 2.0, kx0 + 4.4], [0.86, 0.9], [kz1 - 1.1, kz1 - 0.5], 0.01);                          // prep table with an under-shelf, a cutting board and a knife block
  for (const [x, z] of [[kx0 + 2.03, kz1 - 1.08], [kx0 + 4.37, kz1 - 1.08], [kx0 + 2.03, kz1 - 0.52], [kx0 + 4.37, kz1 - 0.52]] as const) bx("steel", [x - 0.02, x + 0.02], [0, 0.86], [z - 0.02, z + 0.02]);
  rb("steel", [kx0 + 2.03, kx0 + 4.37], [0.3, 0.33], [kz1 - 1.08, kz1 - 0.52], 0.006);
  rb("timber", [kx0 + 2.4, kx0 + 3.2], [0.9, 0.93], [kz1 - 0.95, kz1 - 0.62], 0.01); rb("timber", [kx0 + 3.6, kx0 + 3.8], [0.9, 1.1], [kz1 - 0.9, kz1 - 0.7], 0.012);
  for (let k = 0; k < 3; k++) bx("steel", [kx0 + 3.62 + k * 0.05, kx0 + 3.64 + k * 0.05], [1.1, 1.26], [kz1 - 0.82, kz1 - 0.78]);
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
  plant(B.x + 0.8, 12.6, fh, 1.8, 0.55); plant(E - 0.8, 12.6, fh, 1.8, 0.55); plant(B.x + 0.8, 28.2, fh, 1.6, 0.5); plant(E - 0.8, 28.2, fh, 1.6, 0.5);

  // ---- two switchback stairs, one in each of two opposite courtyard corners
  H.stairs.forEach((st, idx) => {
    const dir = idx === 0 ? 1 : -1, entry = idx === 0 ? st.z : st.z + st.d, n = 10, riser = fh / 2 / n, tread = (st.d - 0.4) / n, half = st.w / 2;
    const zOf = (s: number) => entry + dir * s;
    const span = (a: number, b: number): R => (dir > 0 ? [zOf(a), zOf(b)] : [zOf(b), zOf(a)]);
    for (let k = 1; k <= n; k++) bx("stone", [st.x, st.x + half - 0.05], [0, k * riser], span((k - 1) * tread, k * tread));
    bx("stone", [st.x, st.x + st.w], [0, fh / 2], span(n * tread, n * tread + 0.4));
    for (let k = 1; k <= n; k++) bx("stone", [st.x + half + 0.05, st.x + st.w], [0, fh / 2 + k * riser], span(n * tread - k * tread, n * tread - (k - 1) * tread));
    bx("plaster", [st.x + half - 0.05, st.x + half + 0.05], [0, fh], span(0, n * tread));
    // railings on the open sides of both flights and across the landing: timber handrail, posts and balusters, following the slope of the stair
    const hand = 0.92, xL = st.x + 0.05, xR = st.x + st.w - 0.05, P = (x: number, y: number, sd: number) => new THREE.Vector3(x, y, zOf(sd));
    const rail = (a: THREE.Vector3, b: THREE.Vector3) => add("timber", bar(a, b, 0.055, 0.075));
    rail(P(xL, riser + hand, 0), P(xL, n * riser + hand, (n - 1) * tread)); rail(P(xL, n * riser + hand, (n - 1) * tread), P(xL, fh / 2 + hand, n * tread + 0.4));
    rail(P(xL, fh / 2 + hand, n * tread + 0.4), P(xR, fh / 2 + hand, n * tread + 0.4));
    rail(P(xR, fh / 2 + hand, n * tread + 0.4), P(xR, fh / 2 + hand, n * tread)); rail(P(xR, fh / 2 + hand, n * tread), P(xR, fh + hand, 0));
    for (const [x, sd, y] of [[xL, 0, riser], [xL, (n - 1) * tread, n * riser], [xL, n * tread + 0.4, fh / 2], [xR, n * tread + 0.4, fh / 2], [xR, 0, fh]] as const) bx("timber", [x - 0.04, x + 0.04], [y, y + hand + 0.03], span(sd - 0.04, sd + 0.04));
    for (let k = 1; k < n; k++) {
      const sd1 = (k - 0.5) * tread, sd2 = n * tread - (k - 0.5) * tread;
      bx("timber", [xL - 0.013, xL + 0.013], [k * riser, riser + hand + (sd1 / tread) * riser], span(sd1 - 0.013, sd1 + 0.013));
      bx("timber", [xR - 0.013, xR + 0.013], [fh / 2 + k * riser, fh + hand - (sd2 / tread) * riser], span(sd2 - 0.013, sd2 + 0.013));
    }
    for (let x = xL + 0.12; x < xR - 0.05; x += 0.14) bx("timber", [x - 0.013, x + 0.013], [fh / 2, fh / 2 + hand], span(n * tread + 0.4 - 0.013, n * tread + 0.4 + 0.013));
    // the second handrail of each flight, fixed to the wall between the flights on brass brackets, and a guard along the top of that wall at the upper floor
    const xW1 = st.x + half - 0.1, xW2 = st.x + half + 0.1;
    rail(P(xW1, riser + hand, 0), P(xW1, n * riser + hand, (n - 1) * tread)); rail(P(xW2, fh / 2 + riser + hand, n * tread), P(xW2, fh + hand, 0));
    for (const sd of [0.5, 1.5, 2.5, 3.5, 4.5].map((k) => (k / 5) * n * tread)) {
      const f = sd / tread; bx("brass", [xW1 - 0.05, xW1], [riser + f * riser + hand - 0.1, riser + f * riser + hand], span(sd - 0.02, sd + 0.02)); bx("brass", [xW2, xW2 + 0.05], [fh - f * riser + hand - 0.1, fh - f * riser + hand], span(sd - 0.02, sd + 0.02));
    }
    rail(P(st.x + half, fh + hand, 0), P(st.x + half, fh + hand, n * tread));
    for (const sd of [0, n * tread / 2, n * tread]) bx("timber", [st.x + half - 0.04, st.x + half + 0.04], [fh, fh + hand + 0.03], span(sd - 0.04, sd + 0.04));
    for (let sd = 0.2; sd < n * tread; sd += 0.14) bx("timber", [st.x + half - 0.013, st.x + half + 0.013], [fh, fh + hand], span(sd - 0.013, sd + 0.013));
  });
  // ---- covered link from the hotel entrance to the foot of the hall's stairs, with paving
  const Lk = H.link, xe = Lk.x + Lk.w;
  bx("stone", [Lk.x, xe], [-0.2, 0], [cz - 3, cz + 3]);
  for (let x = Lk.x + 0.4; x <= xe + 0.01; x += 4.0) for (const z of [cz - 1.4, cz + 1.4]) bx("timber", [x - 0.08, x + 0.08], [0, 3.0], [z - 0.08, z + 0.08]);   // posts every four metres
  for (let x = Lk.x; x <= xe + 0.01; x += 1.0) bx("timber", [x - 0.06, x + 0.06], [3.0, 3.16], [cz - 1.65, cz + 1.65]);                                        // cross beams
  for (let k = 0; k < 14; k++) bx("timber", [Lk.x, xe], [3.16, 3.2], [cz - 1.5 + k * 0.23 - 0.025, cz - 1.5 + k * 0.23 + 0.025]);                              // slatted roof: shade without a solid lid

  // ---- courtyard: standing tables on the pool deck and low bollard lights. Nothing stands on the walk from the lobby door along the east side of the courtyard.
  for (const [tx, tz] of [[K.x + K.w / 2 - 1.4, K.z - 0.7], [K.x + K.w / 2 + 1.4, K.z - 0.9], [K.x + K.w / 2, K.z + K.d + 0.8]] as const) {
    bx("timberDark", [tx - 0.05, tx + 0.05], [0, 1.05], [tz - 0.05, tz + 0.05]);
    add("deck", new THREE.CylinderGeometry(0.4, 0.4, 0.05, 20).translate(tx, 1.08, tz));
  }
  for (const [bxx, bz] of [[K.x - 0.2, K.z + 1], [K.x - 0.2, K.z + K.d - 1], [K.x + K.w + 0.2, K.z + 1], [K.x + K.w + 0.2, K.z + K.d - 1]] as const) {
    add("stone", new THREE.CylinderGeometry(0.08, 0.1, 0.5, 8).translate(bxx, 0.25, bz));
    add("glow", new THREE.CylinderGeometry(0.07, 0.07, 0.08, 8).translate(bxx, 0.54, bz));
  }
  // ---- trees: broad shade trees in the courtyard, tall shade trees outside the outer walls (set apart from the walls)
  // none stands in front of the lobby's glass or its door to the courtyard, nor within the canopy's reach of the glass
  const inner: [number, number][] = [[c.x + 1.1, c.z + c.d * 0.45], [c.x + 1.1, c.z + c.d * 0.25], [c.x + 4.3, c.z + c.d - 2.2], [c.x + 1.1, c.z + c.d * 0.82]];
  const pit = { soil: [] as THREE.BufferGeometry[], ring: [] as THREE.BufferGeometry[] };     // every tree stands in a bed of soil, not out of paving
  inner.forEach(([x, z], i) => { const y = treePit(x, z, 1.3, 0, 0.34, pit, true); buildTree({ x, z, y, height: 7.4 + (i % 2) * 0.8, spread: 2.6, trunkR: 0.2, leaves: 260, leafSize: 1.15, seed: 101 + i * 37 }, T); });
  const outer: [number, number][] = [];
  const zoneW = H.zone.w;
  for (let x = 3.0; x < zoneW - 1.5; x += 6.4) { outer.push([x, -dims.tree_gap_m]); outer.push([x + 2.0, D + dims.tree_gap_m]); }
  for (let z = wd + 3.0; z < D - wd - 2; z += 6.4) outer.push([-dims.tree_gap_m, z]);
  outer.forEach(([x, z], i) => { const y = treePit(x, z, 1.25, -0.22, 0.34, pit, false); buildTree({ x, z, y, height: 10.5 + (i % 3) * 0.9, spread: 3.2, trunkR: 0.28, leaves: 300, leafSize: 1.3, seed: 900 + i * 53 }, T); });

  // =====================================================================================================================
  // Garden between the hotel and the hall: a stone promenade on the hall's axis with a slatted covered walk over it, two long reflecting pools,
  // rows of date palms, lawns with flower beds and shrubs, shade trees, benches, lantern posts and stone walkways across the lawns.
  // =====================================================================================================================
  const G = H.garden, gx0 = G.x, gx1 = G.x + G.w, pw = dims.promenade_width_m, pwd = dims.garden_pool_width_m, px0 = gx0 + 3, px1 = gx1 - 3;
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
    const plan = gardenPlan(H, dims);
    for (const [x, zz] of plan.shrubs) buildTree({ x, z: zz, y: 0.1, height: 1.35, spread: 0.85, trunkR: 0.04, leaves: 44, leafSize: 0.5, seed: 3000 + Math.floor(x * 7 + zz) }, T);   // shrubs, in the flower beds
    plan.palms.forEach(([x, z], k) => { treePit(x, z, 0.9, -0.04, 0.2, pit, true); buildPalm(x, z, 8.2 + (k % 3) * 0.7, 5000 + k * 31, P2); });   // date palms in their own beds
    for (const [x, z] of plan.trees) { const y = treePit(x, z, 1.1, -0.04, 0.22, pit, true); buildTree({ x, z, y, height: 8.4, spread: 2.9, trunkR: 0.22, leaves: 250, leafSize: 1.15, seed: 7000 + Math.floor(x + z) }, T); }   // shade trees on the lawns, off the paths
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
  const RP = guestRoomPlan(show, dims), piece = (id: string) => RP.pieces.find((q) => q.id === id)!;
  const bx0 = RP.bx0, bv0 = RP.bv0;
  let mirrorLive: { u: R; y: R; v: number } = { u: [0, 0], y: [0, 0], v: 0 };                                                                           // the bathroom: u from bx0 to ub, v from bv0 to the door wall
  const dry = bx;
  const wl = uc - dims.window_width_m / 2, wr = uc + dims.window_width_m / 2;
  dry("timber", [ua, ub], [0, 0.05], [back, rd]); dry("stone", [bx0, ub], [0, 0.06], [bv0, rd]);              // timber floor in the bedroom, one continuous stone floor in the bathroom
  dry("timber", [ua, ub], [wall - 0.03, wall], [back, rd]);                                                  // timber plank ceiling
  for (const z of [1.2, 2.6, 4.0, 5.4]) rb("timberDark", [ua, ub], [wall - 0.14, wall - 0.03], [z, z + 0.14], 0.01);   // exposed ceiling beams
  dry("plaster", [ua, ua + 0.04], [0, wall], [back, rd]); dry("plaster", [ub - 0.04, ub], [0, wall], [back, bv0 - 0.12]);   // clay plaster on the side walls
  dry("plaster", [ua, wl], [0, wall], [back, back + 0.03]); dry("plaster", [wr, ub], [0, wall], [back, back + 0.03]);       // plaster on the window wall, round the large window and never across it
  dry("plaster", [wl, wr], [0, 0.35], [back, back + 0.03]); dry("plaster", [wl, wr], [2.75, wall], [back, back + 0.03]);
  rb("stone", [wl - 0.1, wr + 0.1], [0.35, 0.4], [back - 0.02, back + 0.24], 0.012);                          // stone window sill
  rb("timber", [wl - 0.09, wl], [0.4, 2.83], [back, back + 0.045], 0.008); rb("timber", [wr, wr + 0.09], [0.4, 2.83], [back, back + 0.045], 0.008); rb("timber", [wl - 0.09, wr + 0.09], [2.75, 2.84], [back, back + 0.045], 0.008);   // window casing
  dry("timber", [wl, wr], [2.08, 2.12], [0.18, 0.28]);                                                      // a transom across the glazing
  for (const x of [uc - 0.05, uc + 0.05]) rb("brass", [x - 0.008, x + 0.008], [1.0, 1.25], [0.14, 0.17], 0.005);   // window handles
  cloth("curtain", ua + 0.5, ua + 1.1, 0.05, 2.93, back + 0.1, 0.025, 3); cloth("curtain", ub - 1.1, ub - 0.5, 0.05, 2.93, back + 0.1, 0.025, 3);      // sheers beside the drapes, so the window stays clear
  cloth("drape", ua, ua + 0.5, 0.02, 2.97, back + 0.17, 0.05, 4); cloth("drape", ub - 0.5, ub, 0.02, 2.97, back + 0.17, 0.05, 4);
  bx("brass", [ua, ub], [2.95, 2.975], [back + 0.1, back + 0.125]); for (let x = ua + 0.1; x < ub; x += 0.18) add("brass", new THREE.TorusGeometry(0.022, 0.004, 6, 12).translate(x, 2.96, back + 0.112));
  // bathroom shell: partition to the bedroom, partition to the hall with a doorway (the sliding door runs on the hall side), tadelakt lining inside
  const bd = RP.bathDoor.v, dA0 = RP.door.u[0], dB0 = RP.door.u[1];
  dry("plaster", [bx0 - 0.12, ub], [0, wall], [bv0 - 0.12, bv0]);
  dry("plaster", [bx0 - 0.12, bx0], [0, wall], [bv0, bd[0]]); dry("plaster", [bx0 - 0.12, bx0], [0, wall], [bd[1], rd]); dry("plaster", [bx0 - 0.12, bx0], [2.1, wall], [bd[0], bd[1]]);
  hinged("room-bath-door", bx0 - 0.06, bd[0] + 0.02, bd[1] - bd[0] - 0.04, 2.06, "z", 1, 1, { radius: 2.4 });   // the bathroom door opens into the bathroom on a hinge
  hinged("room-door", dB0 - 0.03, rd + front + 0.03, dB0 - dA0 - 0.06, 2.14, "x", -1, -1, { radius: 2.8 });   // the guest-room door opens into the room on a hinge
  const lin = (x: R, y: R, z: R) => dry("tadelakt", x, y, z);
  lin([bx0, ub], [0, 2.6], [bv0, bv0 + 0.03]); lin([bx0, bx0 + 0.03], [0, 2.6], [bv0, bd[0]]); lin([bx0, bx0 + 0.03], [0, 2.6], [bd[1], rd]); lin([bx0, bx0 + 0.03], [2.1, 2.6], [bd[0], bd[1]]); lin([bx0, ub], [0, 2.6], [rd - 0.03, rd]); lin([ub - 0.03, ub], [0, 2.6], [bv0, rd]);
  dry("glow", [bx0 + 0.05, ub - 0.05], [2.58, 2.62], [bv0 + 0.03, bv0 + 0.1]);                               // warm indirect strip above the wet wall
  { const sh = bathroomShaft(u1, dims); dry("tadelakt", [sh.u[0] - 0.02, sh.u[1]], [0, 2.6], [sh.v[0] - 0.02, sh.v[0]]); dry("tadelakt", [sh.u[0] - 0.02, sh.u[0]], [0, 2.6], [sh.v[0], sh.v[1]]);
    rb("steel", [sh.u[0] + 0.02, sh.u[1] - 0.02], [2.2, 2.55], [sh.v[0] - 0.04, sh.v[0] - 0.02], 0.004);          // extract grille in the corner shaft
    for (let y = 2.24; y < 2.52; y += 0.05) dry("stoneDark", [sh.u[0] + 0.04, sh.u[1] - 0.04], [y, y + 0.015], [sh.v[0] - 0.05, sh.v[0] - 0.04]); }
  // the bath: a freestanding soaking tub on four feet, a floor-standing filler at its head, a rain shower over its other end, a glass screen on the open side
  { const tc = { u: (piece("tub").u[0] + piece("tub").u[1]) / 2, v: (piece("tub").v[0] + piece("tub").v[1]) / 2 }, tl = (piece("tub").u[1] - piece("tub").u[0]) / 2, tw = (piece("tub").v[1] - piece("tub").v[0]) / 2;
    const prof = [[0, 0.07], [0.2, 0.07], [0.32, 0.1], [0.41, 0.28], [0.44, 0.5], [0.445, 0.56], [0.425, 0.575], [0.405, 0.56], [0.395, 0.5], [0.34, 0.24], [0.24, 0.17], [0, 0.15]].map(([r, y]) => new THREE.Vector2(r, y));
    add("ceramic", new THREE.LatheGeometry(prof, 48).scale(tl / 0.445, 1, tw / 0.445).translate(tc.u, 0, tc.v));                  // an oval shell with a rolled rim, not a box
    for (const [fu, fv] of [[-0.55, -0.4], [-0.55, 0.4], [0.55, -0.4], [0.55, 0.4]] as const) add("brass", new THREE.CylinderGeometry(0.035, 0.045, 0.08, 14).translate(tc.u + fu * tl, 0.04, tc.v + fv * tw));   // four brass feet
    // the filler: a floor-standing brass stem at the head of the tub with a swan neck that reaches over the rim, a lever on each side of the stem
    const sx = piece("tub-filler").u[0] + 0.02, sv = (piece("tub-filler").v[0] + piece("tub-filler").v[1]) / 2;
    add("brass", new THREE.CylinderGeometry(0.055, 0.065, 0.025, 20).translate(sx, 0.0125, sv));
    { const c = new THREE.CatmullRomCurve3([[sx, 0.02, sv], [sx, 0.6, sv], [sx, 0.82, sv], [sx + 0.05, 0.93, sv], [sx + 0.17, 0.97, sv], [sx + 0.27, 0.93, sv], [sx + 0.29, 0.88, sv]].map(([a, b, d]) => new THREE.Vector3(a, b, d))); add("brass", new THREE.TubeGeometry(c, 32, 0.017, 10)); }
    for (const sg of [-1, 1]) { add("brass", new THREE.CylinderGeometry(0.008, 0.008, 0.1, 8).rotateX(Math.PI / 2).translate(sx, 0.7, sv + sg * 0.07)); add("brass", new THREE.SphereGeometry(0.018, 10, 8).translate(sx, 0.7, sv + sg * 0.12)); }
    // the rain shower: an arm out of the wet wall and a round head over the east half of the tub, with a thermostatic valve below it whose levers point into the room
    const hu = tc.u + tl * 0.5, wetV = bv0 + 0.03;
    add("brass", new THREE.CylinderGeometry(0.035, 0.035, 0.012, 20).rotateX(Math.PI / 2).translate(hu, 2.25, wetV + 0.006));
    add("brass", new THREE.CylinderGeometry(0.011, 0.011, tc.v - wetV, 10).rotateX(Math.PI / 2).translate(hu, 2.25, (wetV + tc.v) / 2));
    add("brass", new THREE.CylinderGeometry(0.011, 0.011, 0.07, 10).translate(hu, 2.215, tc.v));
    add("brass", new THREE.CylinderGeometry(0.17, 0.17, 0.018, 36).translate(hu, 2.17, tc.v));
    for (let k = 0; k < 12; k++) { const a = (k / 12) * Math.PI * 2; add("steel", new THREE.CylinderGeometry(0.008, 0.008, 0.004, 6).translate(hu + Math.cos(a) * 0.1, 2.158, tc.v + Math.sin(a) * 0.1)); }
    add("brass", new THREE.CylinderGeometry(0.085, 0.085, 0.016, 28).rotateX(Math.PI / 2).translate(hu, 1.1, wetV + 0.008));
    for (const sg of [-1, 1]) { add("brass", new THREE.CylinderGeometry(0.009, 0.009, 0.075, 8).rotateX(Math.PI / 2).translate(hu + sg * 0.14, 1.1, wetV + 0.04)); add("brass", new THREE.SphereGeometry(0.02, 10, 8).translate(hu + sg * 0.14, 1.1, wetV + 0.08)); add("brass", new THREE.CylinderGeometry(0.03, 0.03, 0.012, 16).rotateX(Math.PI / 2).translate(hu + sg * 0.14, 1.1, wetV + 0.006)); }
    const sc = piece("shower-screen");                                                                           // a fixed glass screen on the open side of the tub, on brass feet, braced to the wet wall by a brass bar
    dry("glass", sc.u, [0.05, 2.0], sc.v); bx("brass", sc.u, [0.0, 0.05], sc.v); bx("brass", [sc.u[0], sc.u[0] + 0.03], [0.05, 2.03], [sc.v[0] - 0.01, sc.v[1] + 0.01]); bx("brass", [sc.u[1] - 0.03, sc.u[1]], [0.05, 2.03], [sc.v[0] - 0.01, sc.v[1] + 0.01]); bx("brass", sc.u, [2.0, 2.03], [sc.v[0] - 0.01, sc.v[1] + 0.01]);
    add("brass", new THREE.CylinderGeometry(0.008, 0.008, sc.v[0] - wetV, 8).rotateX(Math.PI / 2).translate(sc.u[1] - 0.015, 1.98, (sc.v[0] + wetV) / 2));
  }
  // a bath mat beside the tub, and a rug-like stone floor border
  rb("linen", [bx0 + 0.58, bx0 + 1.22], [0.06, 0.068], [4.8, 5.12], 0.003);
  // towel ladder on the east wall: two rails and six bars, stood off the wall on brackets, with two towels over it
  { const tl = piece("towel-ladder"), vv: R = tl.v, yy: R = tl.h, wallU = tl.u[1];
    for (const v of vv) bx("brass", [wallU - 0.07, wallU - 0.045], [yy[0], yy[1]], [v - 0.012, v + 0.012]);
    for (let y = yy[0] + 0.2; y <= yy[1] - 0.1; y += 0.24) { bx("brass", [wallU - 0.07, wallU - 0.045], [y - 0.008, y + 0.008], [vv[0], vv[1]]); bx("brass", [wallU - 0.045, wallU], [y - 0.006, y + 0.006], [vv[0] - 0.004, vv[0] + 0.004]); bx("brass", [wallU - 0.045, wallU], [y - 0.006, y + 0.006], [vv[1] - 0.004, vv[1] + 0.004]); }
    rb("linen", [wallU - 0.115, wallU - 0.07], [1.2, 1.7], [vv[0] + 0.02, vv[1] - 0.02], 0.012); rb("linen", [wallU - 0.115, wallU - 0.07], [0.78, 1.18], [vv[0] + 0.03, vv[1] - 0.03], 0.012); }
  // the toilet: a wall-hung pan with seat and lid, a flush plate in a stone panel, a brass paper holder
  { const wc = piece("toilet"), tx = (wc.u[0] + wc.u[1]) / 2, tz = (wc.v[0] + wc.v[1]) / 2, pan = [[0, 0.02], [0.12, 0.0], [0.19, 0.04], [0.205, 0.12], [0.195, 0.2], [0.178, 0.2], [0.17, 0.12], [0.12, 0.06], [0, 0.07]].map(([r, y]) => new THREE.Vector2(r, y));
    add("ceramic", new THREE.LatheGeometry(pan, 36).scale(1.5, 1, 1.0).translate(tx, 0.23, tz));                                               // wall-hung pan: an oval bowl
    add("ceramic", new THREE.TorusGeometry(0.19, 0.022, 10, 36).rotateX(Math.PI / 2).scale(1.5, 1, 1.0).translate(tx, 0.445, tz));             // seat ring
    add("ceramic", new THREE.CylinderGeometry(0.185, 0.185, 0.02, 36).scale(1.5, 1, 1.0).translate(tx, 0.47, tz));                              // lid
    const wallU = wc.u[1] + 0.02;
    rb("stone", [wallU - 0.08, wallU], [0.42, 1.2], [tz - 0.26, tz + 0.2], 0.01);                                                              // the stone panel that covers the cistern
    bx("brass", [wallU - 0.088, wallU - 0.08], [0.95, 1.07], [tz - 0.075 - 0.04, tz + 0.075 - 0.04]); bx("glow", [wallU - 0.092, wallU - 0.088], [1.0, 1.02], [tz - 0.055 - 0.04, tz + 0.055 - 0.04]);   // flush plate and its light
    rb("ceramic", [wallU - 0.2, wallU - 0.08], [0.46, 0.8], [tz - 0.2, tz + 0.14], 0.03);                                                      // the lower part of the cistern behind the pan
    bx("brass", [wallU - 0.05, wallU], [0.72, 0.74], [piece("toilet").v[0] - 0.4, piece("toilet").v[0] - 0.3]); add("linen", new THREE.CylinderGeometry(0.05, 0.05, 0.1, 14).rotateX(Math.PI / 2).translate(wallU - 0.04, 0.68, piece("toilet").v[0] - 0.35)); }
  // the vanity: a floating stone slab on a timber drawer unit, a vessel basin, a wall-mounted spout and lever, a framed mirror that really reflects the room
  { const vn = piece("vanity"), vu: R = vn.u, vv: R = [vn.v[0], vn.v[1]], cu = (vu[0] + vu[1]) / 2, wallV = vn.v[1], bcz = vv[0] + 0.24;
    rb("stone", vu, [0.8, 0.88], vv, 0.012); rb("timber", [vu[0] + 0.05, vu[1] - 0.05], [0.38, 0.8], [vv[0] + 0.04, vv[1] - 0.02], 0.01);
    bx("glow", [vu[0] + 0.05, vu[1] - 0.05], [0.33, 0.36], [vv[0] + 0.06, vv[1] - 0.04]);                                                      // a light under the unit
    for (const y of [0.52, 0.68]) bx("brass", [cu - 0.1, cu + 0.1], [y, y + 0.014], [vv[0] + 0.02, vv[0] + 0.04]);                             // two drawer pulls
    bx("stoneDark", [vu[0] + 0.07, vu[1] - 0.07], [0.595, 0.605], [vv[0] + 0.039, vv[0] + 0.041]);
    add("linen", new THREE.LatheGeometry([[0, 0], [0.12, 0], [0.19, 0.03], [0.21, 0.1], [0.2, 0.13], [0.18, 0.12], [0.17, 0.06], [0, 0.04]].map(([a, b]) => new THREE.Vector2(a, b)), 28).scale(1.15, 1, 1).translate(cu, 0.88, bcz));
    const tap = [[cu, 1.12, wallV - 0.0], [cu, 1.12, wallV - 0.12], [cu, 1.135, wallV - 0.2], [cu, 1.12, wallV - 0.26], [cu, 1.06, wallV - 0.27]].map(([a, b, d]) => new THREE.Vector3(a, b, d));   // the spout leaves the wall, runs out over the bowl and points down into it
    add("brass", new THREE.TubeGeometry(new THREE.CatmullRomCurve3(tap), 18, 0.012, 8));
    add("brass", new THREE.CylinderGeometry(0.04, 0.04, 0.012, 20).rotateX(Math.PI / 2).translate(cu, 1.12, wallV - 0.006));                    // the wall plate
    add("brass", new THREE.CylinderGeometry(0.008, 0.008, 0.07, 8).translate(cu, 1.17, wallV - 0.06));                                          // the lever on top of the spout
    // the mirror: the glass is a live reflection, the frame and the soft light are geometry
    const mu: R = [cu - 0.55, cu + 0.55], my: R = [1.25, 2.25], mv = wallV - 0.04;
    for (const [x, y, z] of [[[mu[0] - 0.025, mu[1] + 0.025], [my[1], my[1] + 0.025], [mv - 0.005, mv + 0.03]], [[mu[0] - 0.025, mu[1] + 0.025], [my[0] - 0.025, my[0]], [mv - 0.005, mv + 0.03]], [[mu[0] - 0.025, mu[0]], [my[0], my[1]], [mv - 0.005, mv + 0.03]], [[mu[1], mu[1] + 0.025], [my[0], my[1]], [mv - 0.005, mv + 0.03]]] as [R, R, R][]) bx("brass", x, y, z);
    bx("stoneDark", [mu[0], mu[1]], [my[0], my[1]], [mv + 0.008, mv + 0.03]);                                                                       // the backing, behind the glass
    for (const x of [mu[0] - 0.09, mu[1] + 0.07]) bx("glow", [x, x + 0.02], [1.3, 2.2], [wallV - 0.02, wallV - 0.005]);                       // a vertical light strip each side
    mirrorLive = { u: [mu[0], mu[1]], y: my, v: mv };
    // on the slab: a soap dispenser and a small vase with a stem, and two rolled towels on a tray
    add("ceramic", new THREE.CylinderGeometry(0.03, 0.035, 0.12, 16).translate(vu[1] - 0.09, 0.94, vv[0] + 0.15)); add("brass", new THREE.CylinderGeometry(0.008, 0.008, 0.05, 8).translate(vu[1] - 0.09, 1.025, vv[0] + 0.15));
    rb("stoneDark", [vu[0] + 0.03, vu[0] + 0.25], [0.88, 0.895], [vv[0] + 0.05, vv[0] + 0.22], 0.004); for (const dv of [0.09, 0.17]) add("linen", new THREE.CylinderGeometry(0.03, 0.03, 0.18, 14).rotateZ(Math.PI / 2).translate(vu[0] + 0.14, 0.925, vv[0] + dv)); }
  // entrance hall: a wardrobe with a mirrored sliding door
  { const wd0 = piece("wardrobe"); rb("timber", [wd0.u[0] + 0.0, wd0.u[1] - 0.03], [0.04, 2.3], wd0.v, 0.012); bx("stoneDark", [wd0.u[1] - 0.03, wd0.u[1] - 0.026], [0.1, 2.25], [(wd0.v[0] + wd0.v[1]) / 2 - 0.004, (wd0.v[0] + wd0.v[1]) / 2 + 0.004]);
    rb("mirror", [wd0.u[1] - 0.03, wd0.u[1] - 0.01], [0.1, 2.2], [wd0.v[0] + 0.02, (wd0.v[0] + wd0.v[1]) / 2 - 0.01], 0.006); rb("timber", [wd0.u[1] - 0.03, wd0.u[1] - 0.01], [0.1, 2.2], [(wd0.v[0] + wd0.v[1]) / 2 + 0.01, wd0.v[1] - 0.02], 0.006);
    for (const dv of [-0.05, 0.05]) rb("brass", [wd0.u[1] - 0.01, wd0.u[1]], [0.95, 1.3], [(wd0.v[0] + wd0.v[1]) / 2 + dv, (wd0.v[0] + wd0.v[1]) / 2 + dv + 0.018], 0.005); }
  // bedroom: the bed, its head against the east wall. A timber frame on four legs, mattress, duvet, a runner, pillows, an upholstered headboard on the wall behind it
  { const b = piece("bed"), bu: R = b.u, bv: R = b.v;
    rb("timber", bu, [0.14, 0.34], bv, 0.025);
    for (const [x, z] of [[bu[0] + 0.08, bv[0] + 0.08], [bu[1] - 0.08, bv[0] + 0.08], [bu[0] + 0.08, bv[1] - 0.08], [bu[1] - 0.08, bv[1] - 0.08]] as const) bx("timberDark", [x - 0.035, x + 0.035], [0, 0.14], [z - 0.035, z + 0.035]);
    rb("linen", [bu[0] + 0.02, bu[1] - 0.02], [0.34, 0.62], [bv[0] + 0.02, bv[1] - 0.02], 0.05); bx("stoneDark", [bu[0] + 0.02, bu[1] - 0.02], [0.47, 0.475], [bv[0] + 0.02, bv[1] - 0.02]);
    rb("linen", [bu[0] + 0.1, bu[1] - 0.04], [0.62, 0.7], [bv[0] + 0.01, bv[1] - 0.01], 0.05);                                    // the duvet, folded back at the head
    rb("cushion", [bu[0] + 0.95, bu[0] + 1.25], [0.7, 0.725], [bv[0] + 0.01, bv[1] - 0.01], 0.012);                                // a runner across the foot half
    for (const z of [bv[0] + 0.18, bv[0] + 0.93]) { rb("linen", [bu[1] - 0.58, bu[1] - 0.1], [0.7, 0.88], [z, z + 0.7], 0.07); rb("linen", [bu[1] - 0.72, bu[1] - 0.28], [0.76, 0.92], [z + 0.06, z + 0.64], 0.07); }
    rb("cushion", [bu[1] - 0.88, bu[1] - 0.68], [0.72, 0.9], [bv[0] + 0.33, bv[0] + 0.83], 0.07); rb("fabric", [bu[1] - 0.86, bu[1] - 0.7], [0.72, 0.88], [bv[0] + 1.0, bv[0] + 1.5], 0.07);
    rb("fabric", [bu[1] + 0.0, bu[1] + 0.095], [0.4, 1.5], bv, 0.03); for (let k = 1; k < 6; k++) bx("timberDark", [bu[1] - 0.005, bu[1] + 0.0], [0.45, 1.45], [bv[0] + k * ((bv[1] - bv[0]) / 6) - 0.004, bv[0] + k * ((bv[1] - bv[0]) / 6) + 0.004]); bx("brass", [bu[1] - 0.01, bu[1] + 0.0], [1.5, 1.53], bv);
    art("art0", ub, 2.0, (bv[0] + bv[1]) / 2, 1.7, 0.85, "W"); }                                                                  // a painting over the bed
  for (const id of ["nightstand-a", "nightstand-b"]) {                                                                              // bedside tables on brass legs, with a drawer, a brass pull, a stone top and a lamp
    const n = piece(id), zc = (n.v[0] + n.v[1]) / 2;
    rb("timber", n.u, [0.12, 0.46], n.v, 0.015); rb("stoneDark", [n.u[0] - 0.0, n.u[1]], [0.46, 0.49], n.v, 0.008); bx("stoneDark", [n.u[0] - 0.002, n.u[0] + 0.0], [0.2, 0.22], [n.v[0] + 0.03, n.v[1] - 0.03]); bx("brass", [n.u[0] - 0.03, n.u[0] + 0.0], [0.29, 0.31], [zc - 0.06, zc + 0.06]);
    for (const [x, z] of [[n.u[0] + 0.04, n.v[0] + 0.04], [n.u[1] - 0.04, n.v[0] + 0.04], [n.u[0] + 0.04, n.v[1] - 0.04], [n.u[1] - 0.04, n.v[1] - 0.04]] as const) bx("brass", [x - 0.012, x + 0.012], [0, 0.12], [z - 0.012, z + 0.012]);
    lamp(n.u[1] - 0.2, 0.49, zc, 0.5, 0.13);
  }
  { const bn = piece("bench");                                                                                                      // an upholstered bench at the foot of the bed, on four brass legs
    rb("fabric", bn.u, [0.1, 0.4], bn.v, 0.05); rb("linen", [bn.u[0] + 0.015, bn.u[1] - 0.015], [0.4, 0.46], [bn.v[0] + 0.015, bn.v[1] - 0.015], 0.03);
    for (const [x, z] of [[bn.u[0] + 0.05, bn.v[0] + 0.05], [bn.u[1] - 0.05, bn.v[0] + 0.05], [bn.u[0] + 0.05, bn.v[1] - 0.05], [bn.u[1] - 0.05, bn.v[1] - 0.05]] as const) bx("brass", [x - 0.015, x + 0.015], [0, 0.1], [z - 0.015, z + 0.015]); }
  rb("rug", [9.32, ub - 0.5], [0.05, 0.065], [0.95, 3.6], 0.004);
  { const tc = piece("tv-console");                                                                                                  // a television on the wall above a console with a soundbar
    rb("timber", [tc.u[0], tc.u[1]], [0.22, 0.55], tc.v, 0.02); for (const z of [tc.v[0] + 0.3, tc.v[0] + 0.7, tc.v[0] + 1.1]) bx("stoneDark", [tc.u[1], tc.u[1] + 0.002], [0.26, 0.5], [z - 0.003, z + 0.003]);
    for (const [x, z] of [[tc.u[0] + 0.05, tc.v[0] + 0.05], [tc.u[1] - 0.05, tc.v[0] + 0.05], [tc.u[0] + 0.05, tc.v[1] - 0.05], [tc.u[1] - 0.05, tc.v[1] - 0.05]] as const) bx("brass", [x - 0.015, x + 0.015], [0, 0.22], [z - 0.015, z + 0.015]);
    const tvv = (tc.v[0] + tc.v[1]) / 2; rb("tv", [ua, ua + 0.035], [0.95, 1.65], [tvv - 0.55, tvv + 0.55], 0.01); rb("steel", [ua, ua + 0.037], [0.945, 1.655], [tvv - 0.555, tvv + 0.555], 0.006); rb("steel", [ua + 0.06, ua + 0.16], [0.55, 0.6], [tvv - 0.3, tvv + 0.3], 0.02); }
  { const dk = piece("desk");                                                                                                         // a desk at the window on four brass legs, with a lamp and a laptop, and its chair pulled out
    rb("timber", dk.u, [0.72, 0.76], dk.v, 0.008); bx("stoneDark", [dk.u[0] + 0.01, dk.u[1] - 0.01], [0.7, 0.72], [dk.v[0] + 0.01, dk.v[1] - 0.01]);
    for (const [x, z] of [[dk.u[0] + 0.03, dk.v[0] + 0.03], [dk.u[1] - 0.055, dk.v[0] + 0.03], [dk.u[0] + 0.03, dk.v[1] - 0.055], [dk.u[1] - 0.055, dk.v[1] - 0.055]] as const) bx("brass", [x, x + 0.025], [0, 0.72], [z, z + 0.025]);
    lamp(dk.u[1] - 0.2, 0.76, dk.v[0] + 0.2, 0.4, 0.11); rb("linen", [dk.u[0] + 0.3, dk.u[0] + 0.7], [0.76, 0.79], [dk.v[0] + 0.14, dk.v[0] + 0.5], 0.004); rb("tv", [dk.u[0] + 0.32, dk.u[0] + 0.68], [0.79, 0.805], [dk.v[0] + 0.16, dk.v[0] + 0.44], 0.004);
    const ch = piece("desk-chair");
    rb("fabric", [ch.u[0], ch.u[1]], [0.42, 0.5], ch.v, 0.05); rb("fabric", [ch.u[0], ch.u[1]], [0.5, 0.9], [ch.v[1] - 0.06, ch.v[1]], 0.05);
    for (const [x, z] of [[ch.u[0] + 0.04, ch.v[0] + 0.04], [ch.u[1] - 0.04, ch.v[0] + 0.04], [ch.u[0] + 0.04, ch.v[1] - 0.08], [ch.u[1] - 0.04, ch.v[1] - 0.08]] as const) bx("brass", [x - 0.012, x + 0.012], [0, 0.42], [z - 0.012, z + 0.012]); }
  for (const [x, z] of [[uc - 0.6, 2.0], [uc + 0.6, 3.2], [bx0 + 1.1, 5.0]] as const) { add("glow", new THREE.CylinderGeometry(0.1, 0.1, 0.012, 20).translate(x, wall - 0.04, z)); add("brass", new THREE.TorusGeometry(0.105, 0.007, 6, 24).rotateX(Math.PI / 2).translate(x, wall - 0.035, z)); }   // recessed lights
  const roomLights: [number, number, number][] = [[uc - 0.2, 2.5, 2.4], [(bx0 + ub) / 2, 2.5, 5.0], [Lb.x + 4, 2.7, Lb.z + 5], [Lb.x + 4, 2.7, Lb.z + 10], [Kt.x + 4, 2.7, Kt.z + 3.5], [B.x + 3.9, fh + 2.8, B.z + 15]];

  // surface textures are laid on in world space; each material has its own scale (metres per repeat of its texture)
  const uvScale: Record<string, number> = { timber: 1.2, timberDark: 1.2, leaf: 0.9, stone: 1.5, stoneDark: 1.2, deck: 1.0, plaster: 2.0, tadelakt: 1.5, fabric: 0.6, sofa: 0.6, cushion: 0.5, linen: 0.7, steel: 0.8, rug: 3.2, tileW: 0.6, tileD: 0.8 };
  const flatten = (k: string) => { const g = merge(L[k] ?? []); if (uvScale[k] && g.attributes.position) applyWorldUV(g, uvScale[k]!); return g; };
  for (const g of pit.soil) add("soil", g); for (const g of pit.ring) add("stone", g);
  const earth = flatten("earth"); applyWorldUV(earth, tile);
  return {
    earth, plaster: flatten("plaster"), timber: flatten("timber"), timberDark: flatten("timberDark"), tile: flatten("tile"), stone: flatten("stone"), stoneDark: flatten("stoneDark"), deck: flatten("deck"),
    tadelakt: flatten("tadelakt"), water: flatten("water"), poolTile: flatten("poolTile"), glass: flatten("glass"), mirror: flatten("mirror"), tv: flatten("tv"), curtain: flatten("curtain"),
    brass: flatten("brass"), steel: flatten("steel"), linen: flatten("linen"), fabric: flatten("fabric"), sofa: flatten("sofa"), cushion: flatten("cushion"), rug: flatten("rug"), leaf: flatten("leaf"),
    trunk: flatten("trunk"), foliage: flatten("foliage"), glow: flatten("glow"), boundary: flatten("boundary"), ceramic: flatten("ceramic"), shade: flatten("shade"), drape: flatten("drape"), tileW: flatten("tileW"), tileD: flatten("tileD"),
    art0: flatten("art0"), art1: flatten("art1"), art2: flatten("art2"), palmTrunk: mergeTree(P2.trunk), doors,
    bark: mergeTree(T.bark), leaves: mergeTree(T.leaves), core: mergeTree(T.core), fronds: mergeTree(P2.fronds),
    grass: flatten("grass"), soil: flatten("soil"), flowerA: flatten("flowerA"), flowerB: flatten("flowerB"), flowerC: flatten("flowerC"),
    courtLights: [[c.x + 1.5, 3.0, c.z + 2], [c.x + c.w - 1.5, 3.0, c.z + 2], [c.x + 1.5, 3.0, c.z + c.d - 2], [c.x + c.w - 1.5, 3.0, c.z + c.d - 2], [c.x + c.w / 2, 3.2, c.z + c.d / 2]],
    roomLights, vanityMirror: mirrorLive, height: H2 + 0.9,
  };
}
