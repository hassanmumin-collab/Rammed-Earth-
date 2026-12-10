// Procedural concept model of the campus around the hotel and the hall: perimeter wall, corner towers, the main gate, the pedestrian gate, the chicane,
// the guard post, the inspection bay, the barrier line, the car park with parked cars, lawns, fruit trees and shade trees. All sizes come from content/models/campus.json.
// World axes are the hotel's: x east, y up, z south.
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { applyWorldUV } from "./earthMaterial";
import { buildPalm, buildTree, mergeTree, rng, treePit, type PalmGeo, type TreeGeo } from "./treeGeometry";
import { dropoffPalms, type CampusDims, type CampusLayout, type FruitKind } from "../../lib/campusLayout";
import type { SlidingDoor } from "./hotelGeometry";

type R = [number, number];
const box = (x: R, y: R, z: R) => {
  const g = new THREE.BoxGeometry(Math.max(0.001, x[1] - x[0]), Math.max(0.001, y[1] - y[0]), Math.max(0.001, z[1] - z[0]));
  g.translate((x[0] + x[1]) / 2, (y[0] + y[1]) / 2, (z[0] + z[1]) / 2);
  return g;
};
const rbox = (x: R, y: R, z: R, r: number) => {
  const w = Math.max(0.002, x[1] - x[0]), h = Math.max(0.002, y[1] - y[0]), d = Math.max(0.002, z[1] - z[0]);
  const g = new RoundedBoxGeometry(w, h, d, 3, Math.max(0.001, Math.min(r, w / 2.3, h / 2.3, d / 2.3)));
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

/** A wall with a round-headed opening, centred on x = 0, standing on y = 0, thin along z. */
function archWall(width: number, h: number, thick: number, openW: number, spring: number): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(-width / 2, 0); s.lineTo(width / 2, 0); s.lineTo(width / 2, h); s.lineTo(-width / 2, h); s.lineTo(-width / 2, 0);
  const r = openW / 2, hole = new THREE.Path();
  hole.moveTo(-r, 0); hole.lineTo(-r, spring); hole.absarc(0, spring, r, Math.PI, 0, true); hole.lineTo(r, 0); hole.lineTo(-r, 0);
  s.holes.push(hole);
  const g = new THREE.ExtrudeGeometry(s, { depth: thick, bevelEnabled: false, curveSegments: 20 });
  g.translate(0, 0, -thick / 2);
  return g;
}
/** A band of cut stone round an arch: the ring between two round heads, with straight legs to the ground. */
function archBand(openW: number, spring: number, band: number, thick: number): THREE.BufferGeometry {
  const r = openW / 2, R = r + band, s = new THREE.Shape();
  s.moveTo(-R, 0); s.lineTo(-R, spring); s.absarc(0, spring, R, Math.PI, 0, true); s.lineTo(R, 0); s.lineTo(r, 0); s.lineTo(r, spring); s.absarc(0, spring, r, 0, Math.PI, false); s.lineTo(-r, 0); s.lineTo(-R, 0);
  const g = new THREE.ExtrudeGeometry(s, { depth: thick, bevelEnabled: false, curveSegments: 20 });
  g.translate(0, 0, -thick / 2);
  return g;
}
/** One leaf of a pair of arched doors: half an arch, built in local coordinates centred on the leaf (x along the slide, y up). */
function leafShape(side: -1 | 1, halfW: number, spring: number): THREE.BufferGeometry {
  const s = new THREE.Shape(), R = halfW;
  if (side < 0) { s.moveTo(-R, 0); s.lineTo(-R, spring); s.absarc(0, spring, R, Math.PI, Math.PI / 2, true); s.lineTo(0, 0); s.lineTo(-R, 0); }
  else { s.moveTo(0, 0); s.lineTo(0, spring + R); s.absarc(0, spring, R, Math.PI / 2, 0, true); s.lineTo(R, 0); s.lineTo(0, 0); }
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.14, bevelEnabled: false, curveSegments: 18 });
  g.translate(side < 0 ? R / 2 : -R / 2, 0, -0.07);
  return g;
}

/** One leaf of the main gate, hinged at its outer edge: the hinge is the local origin and the leaf runs towards the middle of the gate. `side` -1 is the left leaf. */
function hingedLeaf(side: -1 | 1, gateW: number, spring: number): THREE.BufferGeometry {
  const R = gateW / 2, lw = R - 0.04, sh = new THREE.Shape();
  if (side < 0) { const end = Math.acos((lw - R) / R); sh.moveTo(0, 0); sh.lineTo(0, spring); sh.absarc(R, spring, R, Math.PI, end, true); sh.lineTo(lw, 0); sh.lineTo(0, 0); }
  else { const end = Math.acos((R - lw) / R); sh.moveTo(0, 0); sh.lineTo(0, spring); sh.absarc(-R, spring, R, 0, end, false); sh.lineTo(-lw, 0); sh.lineTo(0, 0); }
  const g = new THREE.ExtrudeGeometry(sh, { depth: 0.14, bevelEnabled: false, curveSegments: 20 }); g.translate(0, 0, -0.07);
  return g;
}
/** The whole arched silhouette of a door, centred on x = 0. */
function fullLeaf(width: number, spring: number): THREE.BufferGeometry {
  const R = width / 2, sh = new THREE.Shape();
  sh.moveTo(-R, 0); sh.lineTo(-R, spring); sh.absarc(0, spring, R, Math.PI, 0, true); sh.lineTo(R, 0); sh.lineTo(-R, 0);
  const g = new THREE.ExtrudeGeometry(sh, { depth: 0.1, bevelEnabled: false, curveSegments: 18 }); g.translate(0, 0, -0.05);
  return g;
}

export interface CampusParts {
  geo: Record<string, THREE.BufferGeometry>;
  doors: SlidingDoor[];
  lights: [number, number, number][];
}
const FRUIT_KEY: Record<FruitKind, string | null> = { mango: "fruit0", lime: "fruit1", lemon: "fruit2", orange: "fruit3", grapefruit: "fruit3", guava: "fruit1", papaya: "fruit0", "date palm": "fruit0", tamarind: null };
const TREE_SPEC: Record<FruitKind, { h: number; sp: number; leaves: number; leaf: number; trunk: number }> = {
  mango: { h: 9.5, sp: 3.8, leaves: 300, leaf: 1.3, trunk: 0.3 }, lime: { h: 4.6, sp: 2.1, leaves: 150, leaf: 0.8, trunk: 0.12 }, lemon: { h: 4.8, sp: 2.2, leaves: 150, leaf: 0.8, trunk: 0.12 },
  orange: { h: 5.4, sp: 2.5, leaves: 170, leaf: 0.85, trunk: 0.14 }, grapefruit: { h: 6.0, sp: 2.8, leaves: 180, leaf: 0.9, trunk: 0.16 }, guava: { h: 5.0, sp: 2.4, leaves: 150, leaf: 0.8, trunk: 0.12 },
  papaya: { h: 4.2, sp: 1.8, leaves: 0, leaf: 0, trunk: 0.14 }, "date palm": { h: 9.0, sp: 3.4, leaves: 0, leaf: 0, trunk: 0.2 }, tamarind: { h: 8.8, sp: 3.4, leaves: 280, leaf: 1.2, trunk: 0.28 },
};

export function buildCampus(C: CampusLayout, c: CampusDims, tile: number): CampusParts {
  const L: Record<string, THREE.BufferGeometry[]> = {};
  const add = (k: string, g: THREE.BufferGeometry) => { (L[k] ??= []).push(g); };
  const bx = (k: string, x: R, y: R, z: R) => add(k, box(x, y, z));
  const rb = (k: string, x: R, y: R, z: R, r: number) => add(k, rbox(x, y, z, r));
  const T: TreeGeo = { bark: [], leaves: [], core: [] }, P: PalmGeo = { trunk: [], fronds: [] };
  const doors: SlidingDoor[] = [], lights: [number, number, number][] = [];
  const { wall: w, gate, ped, gateX } = C;
  const h = w.h, t = w.t, z1 = w.z1, X0 = w.x0, X1 = w.x1, Z0 = w.z0;
  const r = rng(2468);
  const pit = { soil: [] as THREE.BufferGeometry[], ring: [] as THREE.BufferGeometry[] };      // every tree stands in a bed of soil

  // ---- the perimeter wall: rammed earth on a stone plinth, tile coping, a pier at every regular interval. Four runs, open only at the gates.
  const run = (a: number, b: number, fixed: number, alongX: boolean) => {
    if (b - a < 0.01) return;
    const X: R = alongX ? [a, b] : [fixed - t / 2, fixed + t / 2], Zr: R = alongX ? [fixed - t / 2, fixed + t / 2] : [a, b];
    bx("earth", X, [0.35, h], Zr);
    bx("stone", alongX ? [a, b] : [fixed - t / 2 - 0.05, fixed + t / 2 + 0.05], [0, 0.45], alongX ? [fixed - t / 2 - 0.05, fixed + t / 2 + 0.05] : [a, b]);
    bx("tile", alongX ? [a, b] : [fixed - t / 2 - 0.12, fixed + t / 2 + 0.12], [h, h + 0.14], alongX ? [fixed - t / 2 - 0.12, fixed + t / 2 + 0.12] : [a, b]);
    for (let p = Math.ceil(a / c.pier_spacing_m) * c.pier_spacing_m; p < b; p += c.pier_spacing_m) {
      if (alongX && Math.abs(p - gateX) < c.gate_width_m / 2 + c.gate_tower_width_m + 0.5 && fixed === z1) continue;
      for (const s of [-1, 1]) {
        const o = t / 2 + c.pier_proud_m / 2 - 0.02;
        bx("earth", alongX ? [p - c.pier_width_m / 2, p + c.pier_width_m / 2] : [fixed + s * o - c.pier_proud_m / 2, fixed + s * o + c.pier_proud_m / 2], [0.35, h + 0.05], alongX ? [fixed + s * o - c.pier_proud_m / 2, fixed + s * o + c.pier_proud_m / 2] : [p - c.pier_width_m / 2, p + c.pier_width_m / 2]);
        bx("tile", alongX ? [p - c.pier_width_m / 2 - 0.08, p + c.pier_width_m / 2 + 0.08] : [fixed + s * o - c.pier_proud_m / 2 - 0.08, fixed + s * o + c.pier_proud_m / 2 + 0.08], [h + 0.05, h + 0.2], alongX ? [fixed + s * o - c.pier_proud_m / 2 - 0.08, fixed + s * o + c.pier_proud_m / 2 + 0.08] : [p - c.pier_width_m / 2 - 0.08, p + c.pier_width_m / 2 + 0.08]);
      }
    }
  };
  run(X0, X1, Z0, true); run(Z0, z1, X0, false); run(Z0, z1, X1, false);
  const gl = gate.x - c.gate_tower_width_m, gr = gate.x + gate.w + c.gate_tower_width_m, pl = ped.x - 0.9, pr = ped.x + ped.w + 0.9;
  run(X0, gl, z1, true); run(gr, pl, z1, true); run(pr, X1, z1, true);

  // ---- corner towers: rammed earth, a stone plinth, slits, and an open, roofed platform on top with a rail, for guards to see along both walls
  for (const q of C.corners) {
    const cx = q.x + q.w / 2, cz = q.z + q.d / 2, H2 = c.tower_height_m;
    bx("stone", [q.x - 0.1, q.x + q.w + 0.1], [0, 0.5], [q.z - 0.1, q.z + q.d + 0.1]);
    bx("earth", [q.x, q.x + q.w], [0.5, H2], [q.z, q.z + q.d]);
    for (const [fx, fz, nx, nz] of [[0, 1, 0, 1], [0, -1, 0, -1], [1, 0, 1, 0], [-1, 0, -1, 0]] as const) { const px = cx + fx * (q.w / 2 + 0.01), pz = cz + fz * (q.d / 2 + 0.01); bx("glass", [px - (nx ? 0.015 : 0.13), px + (nx ? 0.015 : 0.13)], [4.6, 6.2], [pz - (nz ? 0.015 : 0.13), pz + (nz ? 0.015 : 0.13)]); }
    bx("stone", [q.x - 0.3, q.x + q.w + 0.3], [H2, H2 + 0.25], [q.z - 0.3, q.z + q.d + 0.3]);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) bx("timber", [cx + sx * (q.w / 2 - 0.05) - 0.1, cx + sx * (q.w / 2 - 0.05) + 0.1], [H2 + 0.25, H2 + 3.2], [cz + sz * (q.d / 2 - 0.05) - 0.1, cz + sz * (q.d / 2 - 0.05) + 0.1]);
    for (const [x0, x1, z0, z1b] of [[q.x, q.x + q.w, q.z - 0.05, q.z + 0.05], [q.x, q.x + q.w, q.z + q.d - 0.05, q.z + q.d + 0.05], [q.x - 0.05, q.x + 0.05, q.z, q.z + q.d], [q.x + q.w - 0.05, q.x + q.w + 0.05, q.z, q.z + q.d]] as const) { bx("timber", [x0, x1], [H2 + 1.15, H2 + 1.25], [z0, z1b]); bx("timber", [x0, x1], [H2 + 0.7, H2 + 0.76], [z0, z1b]); }
    const roof = new THREE.CylinderGeometry(0.4, q.w * 0.95, 1.5, 4, 1); roof.rotateY(Math.PI / 4); roof.translate(cx, H2 + 3.95, cz); add("tile", roof);
    bx("timberDark", [cx - 0.08, cx + 0.08], [H2 + 3.2, H2 + 3.4], [cz - 0.08, cz + 0.08]);
    add("glow", new THREE.SphereGeometry(0.09, 10, 8).translate(cx, H2 + 2.9, cz)); lights.push([cx, H2 + 2.7, cz]);
  }

  // ---- the main gate: a gatehouse of rammed earth with a stone-framed arch, tall timber doors with brass studs that slide apart, lanterns, a stone forecourt with water channels
  const gw = c.gate_width_m, towerH = 5.9, spring = c.gate_height_m - gw / 2, gz = z1;
  for (const q of C.gateTowers) {
    bx("stone", [q.x - 0.1, q.x + q.w + 0.1], [0, 0.55], [q.z - 0.1, q.z + q.d + 0.1]);
    bx("earth", [q.x, q.x + q.w], [0.55, towerH], [q.z, q.z + q.d]);
    bx("stone", [q.x - 0.2, q.x + q.w + 0.2], [towerH, towerH + 0.2], [q.z - 0.2, q.z + q.d + 0.2]);
    const rf = new THREE.CylinderGeometry(0.5, q.w * 0.9, 1.5, 4, 1); rf.rotateY(Math.PI / 4); rf.translate(q.x + q.w / 2, towerH + 0.95, q.z + q.d / 2); add("tile", rf);
    const sgn = q.x < gate.x ? -1 : 1, lx = sgn < 0 ? q.x + q.w + 0.05 : q.x - 0.05;                          // lanterns on the inner faces, brass with a warm glow
    for (const zz of [gz + 0.6 + 0.0]) { bx("brass", [lx - 0.03, lx + 0.03], [3.2, 3.6], [zz - 0.03, zz + 0.03]); add("glow", new THREE.SphereGeometry(0.16, 14, 10).translate(lx - sgn * 0.0, 3.85, zz)); lights.push([lx, 3.8, zz + 0.4]); }
    bx("timber", [q.x + 0.4, q.x + q.w - 0.4], [2.2, 2.3], [q.z + q.d - 0.02, q.z + q.d + 0.05]);
  }
  const lintel = archWall(gw + 1.0, towerH, 1.4, gw, spring); lintel.translate(gateX, 0, gz); add("earth", lintel);
  { const band = archBand(gw, spring, 0.55, 1.6); band.translate(gateX, 0, gz); add("stone", band); }
  rb("stone", [gateX - 0.28, gateX + 0.28], [spring + gw / 2 + 0.05, spring + gw / 2 + 0.75], [gz - 0.9, gz + 0.9], 0.04);   // keystone
  rb("brass", [gateX - 1.4, gateX + 1.4], [towerH - 0.55, towerH - 0.1], [gz + 0.7, gz + 0.74], 0.02); bx("tile", [gateX - gw / 2 - 0.3, gateX + gw / 2 + 0.3], [towerH, towerH + 0.18], [gz - 0.85, gz + 0.85]);   // name plate and coping above the arch
  bx("stone", [gate.x - 0.6, gate.x + gw + 0.6], [-0.2, 0.03], [gz - 0.8, gz + 0.8]);                         // threshold
  for (const sgn of [-1, 1] as const) {                                                                        // the two arched door leaves with studs and straps, hinged on the towers, swinging inwards
    const lw = gw / 2 - 0.04, hingeX = gateX + sgn * gw / 2;
    const leaf = hingedLeaf(sgn, gw, spring);
    const studs: THREE.BufferGeometry[] = [], straps: THREE.BufferGeometry[] = [];
    const x0 = sgn < 0 ? 0.08 : -lw + 0.0, x1 = sgn < 0 ? lw : -0.08;
    for (let yy = 0.5; yy < spring + 2.2; yy += 0.5) straps.push(box([sgn < 0 ? 0.04 : -lw + 0.04, sgn < 0 ? lw - 0.04 : -0.04], [yy - 0.05, yy + 0.05], [0.07, 0.1]));
    for (let yy = 0.55; yy < spring + 2.0; yy += 0.5) for (let xx = x0 + 0.3; xx < x1 - 0.2; xx += 0.5) studs.push(new THREE.SphereGeometry(0.045, 8, 6).translate(xx, yy, 0.1));
    { const hx = sgn < 0 ? lw - 0.12 : -(lw - 0.12); straps.push(box([hx - 0.04, hx + 0.04], [1.0, 1.9], [0.07, 0.12])); }                       // the pull handle is part of the leaf: it swings with it
    doors.push({ id: sgn < 0 ? "gate-left" : "gate-right", centre: [hingeX, 0, gz + 0.1], dir: sgn, travel: 0, glass: new THREE.BufferGeometry(), frame: merge([leaf]), handle: merge([...studs, ...straps]), axis: "x", radius: 11, mat: "timberDark", swing: { sign: sgn < 0 ? 1 : -1, angle: 1.75 } });
  }
  // forecourt outside the gate: honed stone with brass inlay lines, a water channel along each side, date palms in stone planters
  const ap = C.apron;
  bx("stoneDark", [ap.x, ap.x + ap.w], [-0.2, 0.006], [ap.z, ap.z + ap.d]);   // a little proud of the road, so the two never share a surface
  for (const x of [gateX - 1.2, gateX + 1.2]) bx("brass", [x - 0.02, x + 0.02], [0, 0.012], [ap.z, ap.z + ap.d]);
  for (const sgn of [-1, 1]) {
    const ch0 = gateX + sgn * (c.gap_m / 2 - 1.3), ch1 = gateX + sgn * (c.gap_m / 2 - 0.5);
    bx("stone", [Math.min(ch0, ch1) - 0.18, Math.max(ch0, ch1) + 0.18], [0, 0.14], [ap.z + 1.5, ap.z + ap.d - 3]); bx("water", [Math.min(ch0, ch1), Math.max(ch0, ch1)], [0.09, 0.1], [ap.z + 1.5, ap.z + ap.d - 3]);
    for (let z = ap.z + 4; z < ap.z + ap.d - 3; z += 5) { const px = gateX + sgn * (c.gap_m / 2 + 0.9); rb("stone", [px - 0.55, px + 0.55], [0, 0.85], [z - 0.55, z + 0.55], 0.06); bx("soil", [px - 0.48, px + 0.48], [0.85, 0.9], [z - 0.48, z + 0.48]); buildPalm(px, z, 7.6 + ((z * 3) % 2), Math.floor(900 + z * 13 + sgn), P, 0.85); }
  }
  // pedestrian gate: a small arch in the wall with a timber door
  { const pw = ped.w, px = ped.x + pw / 2, ph = 2.7, sp2 = ph - pw / 2;
    const piece = archWall(pw + 1.8, h, t + 0.2, pw, sp2); piece.translate(px, 0, z1); add("earth", piece);
    const band = archBand(pw, sp2, 0.3, t + 0.3); band.translate(px, 0, z1); add("stone", band);
    const door = fullLeaf(pw - 0.06, sp2);
    const studs: THREE.BufferGeometry[] = []; for (let yy = 0.5; yy < ph; yy += 0.45) for (let xx = -pw / 2 + 0.3; xx < pw / 2 - 0.2; xx += 0.45) studs.push(new THREE.SphereGeometry(0.04, 8, 6).translate(xx, yy, 0.09));
    doors.push({ id: "pedestrian", centre: [px, 0, z1 + 0.05], dir: 1, travel: pw + 0.1, glass: new THREE.BufferGeometry(), frame: merge([door]), handle: merge(studs.length ? studs : [new THREE.SphereGeometry(0.01)]), axis: "x", radius: 5 });
    for (const sgn of [-1, 1]) { const lx = px + sgn * (pw / 2 + 0.55); bx("brass", [lx - 0.03, lx + 0.03], [2.3, 2.7], [z1 + t / 2 + 0.12, z1 + t / 2 + 0.18]); add("glow", new THREE.SphereGeometry(0.12, 12, 8).translate(lx, 2.95, z1 + t / 2 + 0.2)); }
    bx("stone", [px - pw / 2 - 0.2, px + pw / 2 + 0.2], [-0.2, 0.03], [z1 - 0.5, z1 + 0.5]); }
  for (const x of [gateX - gw / 2 - 2.2, gateX + gw / 2 + 2.2]) lights.push([x, 4.2, z1 + 3]);

  // ---- inside the gate: the drive runs straight to the arrival court past the guard post and the inspection bay
  const drv = C.drive, inner = z1 - t / 2;
  bx("stoneDark", [drv.x - 0.15, drv.x + drv.w + 0.15], [-0.2, 0], [drv.z, inner]);
  for (const x of [drv.x, drv.x + drv.w]) bx("stone", [x - 0.12, x + 0.12], [0, 0.1], [drv.z, inner]);
  const g0 = C.guard;                                                                                       // guard post: earth walls, glazed windows, a tile roof, a door
  bx("stone", [g0.x - 0.1, g0.x + g0.w + 0.1], [0, 0.35], [g0.z - 0.1, g0.z + g0.d + 0.1]); bx("earth", [g0.x, g0.x + g0.w], [0.35, 3.0], [g0.z, g0.z + g0.d]);
  bx("glass", [g0.x + 0.6, g0.x + g0.w - 0.6], [1.0, 2.4], [g0.z + g0.d - 0.02, g0.z + g0.d + 0.02]); bx("glass", [g0.x + g0.w - 0.02, g0.x + g0.w + 0.02], [1.0, 2.4], [g0.z + 0.6, g0.z + g0.d - 0.6]);
  for (const x of [g0.x + 0.6, g0.x + g0.w / 2, g0.x + g0.w - 0.6]) bx("timber", [x - 0.04, x + 0.04], [0.95, 2.45], [g0.z + g0.d, g0.z + g0.d + 0.07]);
  bx("timber", [g0.x + 0.5, g0.x + 1.5], [0.35, 2.3], [g0.z - 0.03, g0.z + 0.02]);
  { const rf = new THREE.CylinderGeometry(0.6, 3.6, 1.2, 4, 1); rf.rotateY(Math.PI / 4); rf.translate(g0.x + g0.w / 2, 3.6, g0.z + g0.d / 2); add("tile", rf); lights.push([g0.x + g0.w + 0.5, 2.6, g0.z + g0.d / 2]); }
  const by = C.bay;                                                                                          // inspection bay: a covered lane, kerbs either side, a roof on timber posts
  bx("stone", [by.x - 0.2, by.x + 0.4], [0, 0.16], [by.z, by.z + by.d]); bx("stone", [by.x + by.w - 0.4, by.x + by.w + 0.2], [0, 0.16], [by.z, by.z + by.d]);
  bx("stoneDark", [gateX - 0.4, gateX + 0.4], [0.0, 0.01], [by.z + 1.6, by.z + by.d - 1.6]);
  for (const sx of [by.x, by.x + by.w]) for (const z of [by.z + 0.2, by.z + by.d - 0.2]) bx("timber", [sx - 0.1, sx + 0.1], [0, 3.6], [z - 0.1, z + 0.1]);
  for (const z of [by.z + 0.2, by.z + by.d - 0.2]) bx("timber", [by.x - 0.3, by.x + by.w + 0.3], [3.6, 3.78], [z - 0.12, z + 0.12]);
  { const prism = new THREE.CylinderGeometry(0.3, by.w * 0.8, 1.0, 4, 1); prism.rotateY(Math.PI / 4); prism.scale(1.0, 1, by.d / by.w * 0.95); prism.translate(gateX, 4.2, by.z + by.d / 2); add("tile", prism); }
  bx("glow", [gateX - 1.2, gateX + 1.2], [3.55, 3.58], [by.z + by.d / 2 - 0.3, by.z + by.d / 2 + 0.3]); lights.push([gateX, 3.3, by.z + by.d / 2]);
  const dp = C.dropoff;                                                                                       // arrival court: a round stone court with a fountain, brass rings, palms
  { const d = new THREE.CylinderGeometry(dp.r, dp.r, 0.21, 48).translate(dp.x, -0.095, dp.z); add("stoneDark", d);
    for (const rr of [dp.r - 0.35, dp.r * 0.55]) add("brass", new THREE.TorusGeometry(rr, 0.018, 6, 64).rotateX(Math.PI / 2).translate(dp.x, 0.012, dp.z));
    add("stone", new THREE.TorusGeometry(1.62, 0.2, 10, 48).rotateX(Math.PI / 2).translate(dp.x, 0.32, dp.z)); add("stone", new THREE.CylinderGeometry(1.5, 1.5, 0.12, 36).translate(dp.x, 0.06, dp.z)); add("water", new THREE.CylinderGeometry(1.5, 1.5, 0.02, 36).translate(dp.x, 0.3, dp.z));
    add("stone", new THREE.CylinderGeometry(0.22, 0.3, 1.1, 14).translate(dp.x, 0.7, dp.z)); add("brass", new THREE.SphereGeometry(0.2, 14, 10).translate(dp.x, 1.35, dp.z)); add("glow", new THREE.SphereGeometry(0.1, 10, 8).translate(dp.x, 1.62, dp.z)); lights.push([dp.x, 2.2, dp.z]);
    dropoffPalms(C).forEach(([px, pz], k) => { treePit(px, pz, 0.9, -0.04, 0.2, pit, true); buildPalm(px, pz, 7.2 + (k % 3) * 0.6, 1300 + k * 29, P); }); }
  for (const [lx, lz] of C.lamps) { bx("stone", [lx - 0.07, lx + 0.07], [0, 3.2], [lz - 0.07, lz + 0.07]); bx("brass", [lx - 0.14, lx + 0.14], [3.2, 3.26], [lz - 0.14, lz + 0.14]); add("glow", new THREE.SphereGeometry(0.16, 12, 8).translate(lx, 3.4, lz)); }
  bx("stone", [gateX - 0.9, gateX + 0.9], [-0.2, 0], [28.9, dp.z - dp.r + 0.2]); bx("stone", [gateX - 0.9, gateX + 0.9], [-0.2, 0.12], [37.2, 39.6]);   // the path from the court into the garden, over the flower bed

  // ---- lawns on the open ground inside the wall
  const gn = -0.13, gt = -0.04;
  for (const [x0, x1, z0, z1b] of [[X0 + 0.5, X1 - 0.5, Z0 + 0.5, -0.0], [X0 + 0.5, X1 - 0.5, C.site.d, z1 - 0.5], [X0 + 0.5, 0, 0, C.site.d], [C.site.w, X1 - 0.5, 0, C.site.d]] as const) bx("grass", [x0, x1], [gn, gt], [z0, z1b]);

  // ---- outside the wall: the line of bollards and planters (the vehicle barrier line), the car park beyond it with parked cars and shade trees, the road
  for (const [bxx, bzz] of C.bollards) { add("stone", new THREE.CylinderGeometry(0.17, 0.2, 0.95, 14).translate(bxx, 0.475, bzz)); add("brass", new THREE.CylinderGeometry(0.17, 0.17, 0.04, 14).translate(bxx, 0.96, bzz)); }
  for (const [pxx, pzz] of C.planters) { rb("stone", [pxx - 0.75, pxx + 0.75], [0, 1.0], [pzz - 0.75, pzz + 0.75], 0.08); bx("soil", [pxx - 0.65, pxx + 0.65], [1.0, 1.06], [pzz - 0.65, pzz + 0.65]); buildTree({ x: pxx, z: pzz, y: 1.05, height: 1.6, spread: 0.8, trunkR: 0.04, leaves: 50, leafSize: 0.5, seed: Math.floor(pxx * 5 + pzz * 3) + 1100 }, T); }
  const rd = C.road, ai = C.aisle;
  bx("asphalt", [ai.x, ai.x + ai.w], [-0.2, 0], [ai.z, ai.z + ai.d]); for (const l of C.lot) bx("asphalt", [l.x, l.x + l.w], [-0.2, 0.014], [l.z, l.z + l.d]); bx("asphalt", [rd.x, rd.x + rd.w], [-0.2, 0], [rd.z, rd.z + rd.d]);
  bx("stone", [ai.x, ai.x + ai.w], [0, 0.12], [rd.z - 0.5, rd.z - 0.3]); bx("stone", [rd.x, rd.x + rd.w], [0, 0.12], [rd.z + rd.d + 0.3, rd.z + rd.d + 0.5]);                    // kerbs
  for (let x = rd.x + 2; x < rd.x + rd.w - 2; x += 6) bx("paint", [x, x + 3], [0.002, 0.012], [rd.z + rd.d / 2 - 0.08, rd.z + rd.d / 2 + 0.08]);
  for (const zz of [rd.z + 0.25, rd.z + rd.d - 0.25]) bx("paint", [rd.x, rd.x + rd.w], [0.002, 0.012], [zz - 0.06, zz + 0.06]);
  bx("asphalt", [C.apron.x, C.apron.x + C.apron.w], [-0.2, 0], [C.apron.z, rd.z]);
  for (const s of C.stalls) {
    // a bay is marked, not occupied: side lines, a back line, a wheel stop, and a shade tree in a stone-edged bed in every seventh place
    if (s.tree) { rb("stone", [s.x + 0.12, s.x + s.w - 0.12], [0, 0.2], [s.z + 0.3, s.z + s.d - 0.3], 0.04); bx("soil", [s.x + 0.26, s.x + s.w - 0.26], [0.1, 0.22], [s.z + 0.44, s.z + s.d - 0.44]); continue; }
    bx("paint", [s.x, s.x + 0.1], [0.014, 0.022], [s.z, s.z + s.d]); bx("paint", [s.x + s.w - 0.1, s.x + s.w], [0.014, 0.022], [s.z, s.z + s.d]); bx("paint", [s.x, s.x + s.w], [0.014, 0.022], [s.z, s.z + 0.1]);
    rb("stone", [s.x + 0.4, s.x + s.w - 0.4], [0.014, 0.12], [s.z + 0.35, s.z + 0.55], 0.04);
  }
  const last = C.stalls[C.stalls.length - 1];
  void last;
  for (const [tx, tz] of C.streetTrees) buildTree({ x: tx, z: tz, y: 0.22, height: 8.6 + r() * 1.2, spread: 3.1, trunkR: 0.24, leaves: 260, leafSize: 1.2, seed: 4000 + Math.floor(tx * 3 + tz) }, T);

  // ---- inside the wall: low shrubs against it, fruit trees set well back, with fruit on them
  for (const [sx, sz] of C.shrubs) { treePit(sx, sz, 0.55, -0.04, 0.12, pit, false); buildTree({ x: sx, z: sz, y: 0.05, height: 1.0 + r() * 0.35, spread: 0.7 + r() * 0.25, trunkR: 0.03, leaves: 36, leafSize: 0.4, seed: 2000 + Math.floor(sx * 3 + sz * 7) }, T); }
  const fruitSphere = (key: string, x: number, y: number, z: number, rad: number) => add(key, new THREE.SphereGeometry(rad, 8, 6).translate(x, y, z));
  for (const f of C.fruit) {
    const sp = TREE_SPEC[f.kind], fk = FRUIT_KEY[f.kind], seed = 8000 + Math.floor(f.x * 7 + f.z * 3);
    const ytop = treePit(f.x, f.z, 1.35, -0.04, 0.22, pit, true);
    if (f.kind === "date palm" || f.kind === "papaya") { buildPalm(f.x, f.z, sp.h, seed, P, f.kind === "papaya" ? 0.5 : 1); if (fk) for (let q = 0; q < 6; q++) { const a = q / 6 * Math.PI * 2; fruitSphere(fk, f.x + Math.cos(a) * 0.32, sp.h - 0.5 - (q % 2) * 0.12, f.z + Math.sin(a) * 0.32, f.kind === "papaya" ? 0.14 : 0.07); } continue; }
    buildTree({ x: f.x, z: f.z, y: ytop, height: sp.h, spread: sp.sp, trunkR: sp.trunk, leaves: sp.leaves, leafSize: sp.leaf, seed }, T);
    if (fk) { const fr = rng(seed + 5); for (let q = 0; q < 16; q++) { const a = fr() * Math.PI * 2, rr = sp.sp * (0.45 + fr() * 0.45); fruitSphere(fk, f.x + Math.cos(a) * rr, sp.h * (0.52 + fr() * 0.32), f.z + Math.sin(a) * rr, f.kind === "mango" ? 0.13 : f.kind === "lime" || f.kind === "lemon" ? 0.07 : 0.1); } }
  }
  for (const g of pit.soil) add("soil", g); for (const g of pit.ring) add("stone", g);
  void tile;
  const geo: Record<string, THREE.BufferGeometry> = {};
  for (const k of Object.keys(L)) geo[k] = merge(L[k]!);
  geo.earth = geo.earth ?? new THREE.BufferGeometry();
  applyWorldUV(geo.earth, tile);
  for (const k of ["stone", "stoneDark", "timber", "timberDark", "asphalt", "tile"]) if (geo[k]) applyWorldUV(geo[k]!, k === "asphalt" ? 2.5 : k === "tile" ? 1 : 1.5);
  geo.bark = mergeTree(T.bark); geo.leaves = mergeTree(T.leaves); geo.core = mergeTree(T.core); geo.palmTrunk = mergeTree(P.trunk); geo.fronds = mergeTree(P.fronds);
  return { geo, doors, lights };
}
