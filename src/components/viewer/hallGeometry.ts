// Procedural draft of the round meeting hall. Every size comes from content/models/meeting-hall.json.
// All geometry is built in WORLD space. Axes: +x east, +y up, -z north. World polar angle phi: x = r cos(phi), z = r sin(phi).
// Entrance on the west (phi = 180 deg). Stage on the east. Tiered seating on the other three sides.
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { HallDims, Palette } from "../../lib/model-schema";
import { aisleAngles, ceilingY, eaveRadius, outerStairSteps, platformOuterRadius, rampHeightAt, rampLayout, roofY, rows, seatingOuterRadius, seats, stageRamp, stageSector, stageStairSteps, toiletBlock } from "../../lib/hallLayout";
import { applyWorldUV } from "./earthMaterial";

const TAU = Math.PI * 2;
const rad = (d: number) => (d * Math.PI) / 180;
type Range = [number, number];

// ---------------------------------------------------------------- helpers
const merge = (list: THREE.BufferGeometry[]) => {
  const flat = list.map((g) => {
    const f = g.index ? g.toNonIndexed() : g;
    for (const k of Object.keys(f.attributes)) if (!["position", "normal", "uv"].includes(k)) f.deleteAttribute(k);
    if (!f.attributes.uv) f.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(f.attributes.position!.count * 2), 2));
    return f;
  });
  const m = mergeGeometries(flat, false);
  if (!m) throw new Error("Could not merge geometry");
  return m;
};

/** Axis-aligned box from ranges, with soft corners if radius > 0. */
function box(x: Range, y: Range, z: Range, radius = 0): THREE.BufferGeometry {
  const w = Math.max(0.001, x[1] - x[0]), h = Math.max(0.001, y[1] - y[0]), d = Math.max(0.001, z[1] - z[0]);
  const r = Math.min(radius, w / 2.2, h / 2.2, d / 2.2);
  const g: THREE.BufferGeometry = r > 0.002 ? new RoundedBoxGeometry(w, h, d, 2, r) : new THREE.BoxGeometry(w, h, d);
  g.translate((x[0] + x[1]) / 2, (y[0] + y[1]) / 2, (z[0] + z[1]) / 2);
  return g;
}

/** A box laid out radially: radial extent r0..r1, tangential width w, centred on angle phi. */
function radialBox(r0: number, r1: number, w: number, y0: number, y1: number, phi: number, radius = 0): THREE.BufferGeometry {
  const rr = Math.min(radius, (r1 - r0) / 2.2, w / 2.2, (y1 - y0) / 2.2);
  const g: THREE.BufferGeometry = rr > 0.002 ? new RoundedBoxGeometry(r1 - r0, y1 - y0, w, 2, rr) : new THREE.BoxGeometry(r1 - r0, y1 - y0, w);
  g.translate((r0 + r1) / 2, (y0 + y1) / 2, 0);
  g.rotateY(-phi);
  return g;
}

/**
 * Part of a ring: radii r0..r1, world angles phiA..phiB (radians, phiB > phiA), heights y0..y1.
 * Built as an extruded annular sector. Shape angle a = -phi because the extrusion is rotated into the horizontal plane.
 */
function sector(r0: number, r1: number, phiA: number, phiB: number, y0: number, y1: number, bevel = 0): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.absarc(0, 0, r1, -phiB, -phiA, false);
  shape.absarc(0, 0, r0, -phiA, -phiB, true);
  shape.closePath();
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: y1 - y0, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 1,
    curveSegments: Math.max(3, Math.ceil((phiB - phiA) / (TAU / 128))),
  });
  g.rotateX(-Math.PI / 2);
  g.translate(0, y0, 0);
  return g;
}

/** A whole ring (with a hole). */
function ring(r0: number, r1: number, y0: number, y1: number, bevel = 0): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.absarc(0, 0, r1, 0, TAU, false);
  const hole = new THREE.Path();
  hole.absarc(0, 0, r0, 0, TAU, true);
  shape.holes.push(hole);
  const g = new THREE.ExtrudeGeometry(shape, { depth: y1 - y0, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 1, curveSegments: 128 });
  g.rotateX(-Math.PI / 2);
  g.translate(0, y0, 0);
  return g;
}

/**
 * Texture coordinates for curved walls: u follows the arc length, v follows height, so lift lines stay level.
 * Flat top and bottom faces use plan coordinates.
 */
function applyCylUV(geo: THREE.BufferGeometry, phiCentre: number, rRef: number, tile: number) {
  const pos = geo.attributes.position!, nor = geo.attributes.normal!;
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    if (Math.abs(nor.getY(i)) > 0.7) { uv[i * 2] = x / tile; uv[i * 2 + 1] = z / tile; continue; }
    let d = Math.atan2(z, x) - phiCentre;
    d = ((d + Math.PI) % TAU + TAU) % TAU - Math.PI;
    uv[i * 2] = (rRef * (phiCentre + d)) / tile;
    uv[i * 2 + 1] = y / tile;
  }
  geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
}

/** Matrix for a slat or rafter: length along `dir`, width horizontal and tangential to the circle at angle phi. */
function beamMatrix(centre: THREE.Vector3, dir: THREE.Vector3, phi: number): THREE.Matrix4 {
  const xAxis = dir.clone().normalize();
  const zAxis = new THREE.Vector3(-Math.sin(phi), 0, Math.cos(phi));
  const yAxis = new THREE.Vector3().crossVectors(zAxis, xAxis).normalize();
  const m = new THREE.Matrix4().makeBasis(xAxis, yAxis, zAxis);
  m.scale(new THREE.Vector3(dir.length(), 1, 1));
  m.setPosition(centre);
  return m;
}

/**
 * A ramp, kerb or rail that follows the circle: radii rIn..rOut, angles phi0..phi1, rising from y0 to y1 in n segments.
 * thickness null: solid down to the ground. Otherwise a slab of that thickness. Use with a double-sided material.
 */
function arcRamp(rIn: number, rOut: number, phi0: number, phi1: number, y0: number, y1: number, n: number, thickness: number | null): THREE.BufferGeometry {
  const v: number[] = [];
  const P = (r: number, phi: number, y: number): number[] => [r * Math.cos(phi), y, r * Math.sin(phi)];
  const quad = (a: number[], b: number[], c: number[], e: number[]) => v.push(...a, ...b, ...c, ...a, ...c, ...e);
  const yTop = (i: number) => y0 + ((y1 - y0) * i) / n;
  const yBot = (i: number) => (thickness == null ? 0 : yTop(i) - thickness);
  const ph = (i: number) => phi0 + ((phi1 - phi0) * i) / n;
  for (let i = 0; i < n; i++) {
    quad(P(rIn, ph(i), yTop(i)), P(rOut, ph(i), yTop(i)), P(rOut, ph(i + 1), yTop(i + 1)), P(rIn, ph(i + 1), yTop(i + 1)));
    quad(P(rOut, ph(i), yBot(i)), P(rOut, ph(i + 1), yBot(i + 1)), P(rOut, ph(i + 1), yTop(i + 1)), P(rOut, ph(i), yTop(i)));
    quad(P(rIn, ph(i), yBot(i)), P(rIn, ph(i), yTop(i)), P(rIn, ph(i + 1), yTop(i + 1)), P(rIn, ph(i + 1), yBot(i + 1)));
    if (thickness != null) quad(P(rIn, ph(i), yBot(i)), P(rIn, ph(i + 1), yBot(i + 1)), P(rOut, ph(i + 1), yBot(i + 1)), P(rOut, ph(i), yBot(i)));
  }
  for (const i of [0, n]) quad(P(rIn, ph(i), yBot(i)), P(rOut, ph(i), yBot(i)), P(rOut, ph(i), yTop(i)), P(rIn, ph(i), yTop(i)));
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(v, 3));
  g.computeVertexNormals();
  return g;
}

/** A straight sloping bar (a stair rail) from a to b, with a square-ish section. */
function beamGeo(a: THREE.Vector3, b: THREE.Vector3, thick: number, width: number): THREE.BufferGeometry {
  const dir = b.clone().sub(a), len = dir.length(), x = dir.normalize();
  const z = new THREE.Vector3().crossVectors(x, new THREE.Vector3(0, 1, 0)).normalize();
  const y = new THREE.Vector3().crossVectors(z, x);
  const g = new THREE.BoxGeometry(len, thick, width);
  g.applyMatrix4(new THREE.Matrix4().makeBasis(x, y, z).setPosition(a.clone().add(b).multiplyScalar(0.5)));
  return g;
}

// ---------------------------------------------------------------- the hall
/** A sliding door panel: it stays shut until someone comes near, then slides open along z by `travel` metres in direction `dir`. Positions are in the hall's own coordinates. */
export interface HallDoor { id: string; centre: [number, number, number]; dir: 1 | -1; travel: number; glass: THREE.BufferGeometry; frame: THREE.BufferGeometry; handle: THREE.BufferGeometry; axis: "z"; radius: number }
export interface HallParts {
  entranceDoors: HallDoor[];
  earth: THREE.BufferGeometry;
  plinth: THREE.BufferGeometry;
  footing: THREE.BufferGeometry;
  bondBeam: THREE.BufferGeometry;
  glass: THREE.BufferGeometry;
  frames: THREE.BufferGeometry;
  roofCone: THREE.BufferGeometry;
  fascia: THREE.BufferGeometry;
  rafterGeo: THREE.BufferGeometry; rafterMatrices: THREE.Matrix4[];
  compressionRing: THREE.BufferGeometry;
  plasterSkin: THREE.BufferGeometry;
  slatGeo: THREE.BufferGeometry; slatMatrices: THREE.Matrix4[];
  floor: THREE.BufferGeometry; inlay: THREE.BufferGeometry;
  tierRows: THREE.BufferGeometry[];
  podium: THREE.BufferGeometry; platformTrim: THREE.BufferGeometry; platformInlay: THREE.BufferGeometry;
  stairsOut: THREE.BufferGeometry; ramp: THREE.BufferGeometry; rails: THREE.BufferGeometry; carpet: THREE.BufferGeometry; stageWall: THREE.BufferGeometry;
  stage: THREE.BufferGeometry;
  stageSteps: THREE.BufferGeometry; stageRamp: THREE.BufferGeometry;
  toiletWalls: THREE.BufferGeometry; toiletRoof: THREE.BufferGeometry; toiletDoors: THREE.BufferGeometry; toiletSigns: THREE.BufferGeometry;
  stepLights: THREE.BufferGeometry;
  seatLeather: THREE.BufferGeometry; seatTimber: THREE.BufferGeometry; seatMatrices: THREE.Matrix4[]; seatRowCounts: number[];
  ceilingBacking: THREE.BufferGeometry;
  ceilingSlatGeo: THREE.BufferGeometry; ceilingSlatMatrices: THREE.Matrix4[];
  ceilingRings: THREE.BufferGeometry;
  brassRing: THREE.BufferGeometry; oculusGlow: THREE.BufferGeometry; coveLight: THREE.BufferGeometry;
  pendantStems: THREE.BufferGeometry; pendantBulbs: THREE.BufferGeometry;
  lightPositions: [number, number, number][];
  eaveY: number; baseY: number; platformY: number; seatCount: number; liftsTotal: number;
}

export function buildHall(d: HallDims, p: Palette): HallParts {
  const R = d.internal_radius_m, t = d.wall_thickness_m, Ro = R + t, Rm = R + t / 2, H = d.wall_height_m, plin = d.plinth_height_m, bb = d.bond_beam_depth_m;
  const sill = d.clerestory_sill_m, head = d.clerestory_head_m, ow = d.clerestory_opening_width_m, eh = d.entrance_height_m;
  const nb = d.buttress_count, bay = TAU / nb, halfW = ow / 2 / Rm, eHalf = d.entrance_width_m / 2 / Rm;
  const tile = p.tile_size_m, softR = 0.035;
  const aisles = aisleAngles(d);
  const stage = stageSector(d);
  const seatFrom = rad(d.seating_start_deg), seatTo = seatFrom + rad(d.seating_sweep_deg);

  // ---- rammed earth wall: lower band (with the entrance gap), piers between windows, lintel over the entrance, head band, buttresses
  const earth: THREE.BufferGeometry[] = [];
  const cyl = (g: THREE.BufferGeometry, phiC: number) => { applyCylUV(g, phiC, Rm, tile); earth.push(g); };
  cyl(sector(R, Ro, Math.PI + eHalf, Math.PI - eHalf + TAU, plin, sill, softR), 0);                          // lower band, all round except the entrance
  cyl(sector(R, Ro, Math.PI - eHalf, Math.PI + eHalf, eh, sill, softR), Math.PI);                             // lintel band over the entrance
  for (let i = 0; i < nb; i++) {                                                                               // piers between clerestory windows
    const a = i * bay + halfW, b = (i + 1) * bay - halfW;
    cyl(sector(R, Ro, a, b, sill, head, softR), (a + b) / 2);
  }
  { const g = ring(R, Ro, head, H, softR); applyCylUV(g, 0, Rm, tile); earth.push(g); }                        // head band
  for (let i = 0; i < nb; i++) {                                                                               // buttresses on the outside
    const g = radialBox(Ro - 0.1, Ro + d.buttress_projection_m, d.buttress_width_m, plin, H, (i + 0.5) * bay, softR);
    applyWorldUV(g, tile);
    earth.push(g);
  }

  // ---- stone plinth, concrete footing ring, timber bond beam ring
  const plinth = sector(R - 0.02, Ro + 0.05, Math.PI + eHalf, Math.PI - eHalf + TAU, 0, plin, 0.015); applyCylUV(plinth, 0, Rm, 0.9);   // open at the entrance: the carpet runs over the threshold
  const footing = ring(Rm - d.footing_width_m / 2, Rm + d.footing_width_m / 2, -d.footing_depth_m, 0);
  const bondBeam = ring(R, Ro, H, H + bb);

  // ---- glazing in the clerestory openings and in the entrance doors, door frame, canopy
  const glass: THREE.BufferGeometry[] = [];
  for (let i = 0; i < nb; i++) glass.push(radialBox(Rm - 0.015, Rm + 0.015, ow, sill, head, i * bay));
  const frames: THREE.BufferGeometry[] = [];
  const eRr = R + 0.12, ew = d.entrance_width_m;
  const atZ = (z: number, y0: number, y1: number, w: number, th: number) => { const x = -Math.sqrt(eRr * eRr - z * z); return box([x - th / 2, x + th / 2], [y0, y1], [z - w / 2, z + w / 2]); };
  for (const s of [-1, 1]) frames.push(atZ(s * ew / 2, 0, eh, 0.1, 0.16));                                     // the two jambs of the entrance
  frames.push(atZ(0, eh - 0.08, eh + 0.04, ew + 0.1, 0.16));                                                  // the head with the track housing
  frames.push(box([-Ro - 0.2, -R + 0.1], [0, 0.03], [-ew / 2, ew / 2]));                                       // threshold
  // the entrance doors: two glass panels that slide apart as people come near
  const entranceDoors: HallDoor[] = [];
  { const pw = ew / 2 - 0.02, ph = eh - 0.1;
    for (const s of [-1, 1] as const) {
      const zc = s * ew / 4, xc = -Math.sqrt(eRr * eRr - zc * zc);
      const lb = (z: [number, number], y: [number, number], x: [number, number]) => box(x, y, z);
      entranceDoors.push({
        id: s < 0 ? "hall-left" : "hall-right", centre: [xc, d.platform_height_m + ph / 2 + 0.04, zc], dir: s, travel: pw + 0.1, axis: "z", radius: 3.6,
        glass: lb([-pw / 2 + 0.05, pw / 2 - 0.05], [-ph / 2 + 0.07, ph / 2 - 0.07], [-0.015, 0.015]),
        frame: merge([lb([-pw / 2, pw / 2], [-ph / 2, -ph / 2 + 0.07], [-0.04, 0.04]), lb([-pw / 2, pw / 2], [ph / 2 - 0.07, ph / 2], [-0.04, 0.04]), lb([-pw / 2, -pw / 2 + 0.05], [-ph / 2, ph / 2], [-0.04, 0.04]), lb([pw / 2 - 0.05, pw / 2], [-ph / 2, ph / 2], [-0.04, 0.04])]),
        handle: merge([lb([-s * (pw / 2 - 0.12) - 0.012, -s * (pw / 2 - 0.12) + 0.012], [-0.45, 0.45], [0.04, 0.06]), lb([-s * (pw / 2 - 0.12) - 0.012, -s * (pw / 2 - 0.12) + 0.012], [-0.45, 0.45], [-0.06, -0.04])]),
      });
    }
  }
  frames.push(box([-Ro - 3.0, -Ro + 0.1], [eh + 0.5, eh + 0.62], [-ew / 2 - 1.2, ew / 2 + 1.2]));               // canopy
  for (const s of [1, -1]) frames.push(box([-Ro - 2.9, -Ro - 2.7], [0, eh + 0.5], [s * (ew / 2 + 1.1) - 0.1, s * (ew / 2 + 1.1) + 0.1]));

  // ---- roof: a low cone with deep eaves, radial rafters, a ring at the top
  const Re = eaveRadius(d), yEave = roofY(d, Re), yApex = roofY(d, 0.02);
  const roofCone = new THREE.CylinderGeometry(0.02, Re, yApex - yEave, 128, 1, true);   // closed at the apex: no sun through the top
  roofCone.translate(0, (yEave + yApex) / 2, 0);
  const fascia = new THREE.CylinderGeometry(Re, Re, 0.28, 128, 1, true);
  fascia.translate(0, yEave - 0.05, 0);
  const rafterGeo = new THREE.BoxGeometry(1, 0.24, 0.14);
  const rafterMatrices: THREE.Matrix4[] = [];
  for (let i = 0; i < d.rafter_count; i++) {
    const phi = (i * TAU) / d.rafter_count, c = Math.cos(phi), s = Math.sin(phi);
    const A = new THREE.Vector3(Re * c, yEave - 0.18, Re * s), B = new THREE.Vector3(0.5 * c, yApex - 0.18, 0.5 * s);
    rafterMatrices.push(beamMatrix(A.clone().add(B).multiplyScalar(0.5), B.clone().sub(A), phi));
  }
  const compressionRing = new THREE.TorusGeometry(0.7, 0.14, 8, 32); compressionRing.rotateX(Math.PI / 2); compressionRing.translate(0, yApex - 0.18, 0);

  // ---- interior finishes: clay plaster skin (not behind the stage), timber slat band, honed stone floor with a brass inlay
  const plaster: THREE.BufferGeometry[] = [];
  const skin = (a: number, b: number, y0: number, y1: number) => { if (b - a > 0.001) plaster.push(sector(R - 0.04, R, a, b, y0, y1)); };
  skin(seatFrom, Math.PI - eHalf, 0, sill); skin(Math.PI + eHalf, seatTo, 0, sill);
  for (let i = 0; i < nb; i++) {
    const a = i * bay + halfW, b = (i + 1) * bay - halfW, c = (a + b) / 2;
    if (c > seatFrom + 0.01 && c < seatTo - 0.01) skin(a, b, sill, head);
  }
  const slatGeo = new THREE.BoxGeometry(0.03, d.slat_band_high_m - d.slat_band_low_m, 0.07);
  const slatMatrices: THREE.Matrix4[] = [];
  const dPhi = 0.13 / (R - 0.06);
  for (let phi = seatFrom + 0.03; phi < seatTo - 0.03; phi += dPhi) {
    if (Math.abs(phi - Math.PI) < eHalf + 0.03) continue;
    const m = new THREE.Matrix4().makeRotationY(-phi);
    m.setPosition((R - 0.07) * Math.cos(phi), (d.slat_band_low_m + d.slat_band_high_m) / 2, (R - 0.07) * Math.sin(phi));
    slatMatrices.push(m);
  }
  const floor = new THREE.CircleGeometry(R, 128); floor.rotateX(-Math.PI / 2); floor.translate(0, 0.01, 0);
  const inlay = new THREE.RingGeometry(d.arena_radius_m - 0.35, d.arena_radius_m - 0.27, 128); inlay.rotateX(-Math.PI / 2); inlay.translate(0, 0.03, 0);

  // ---- tiered seating: slabs per row (a row is higher than the one in front), stairs in the aisles, stairs behind the top row
  const rr = rows(d), aw = d.aisle_width_m;
  const tierRows: THREE.BufferGeometry[] = rr.map((row) => {
    const parts: THREE.BufferGeometry[] = [];
    for (let b = 0; b < aisles.length - 1; b++) {
      const a0 = aisles[b]! + aw / 2 / row.midRadius, a1 = aisles[b + 1]! - aw / 2 / row.midRadius;
      if (a1 > a0) parts.push(sector(row.innerRadius, row.outerRadius, a0, a1, 0, row.topHeight, 0.008));
    }
    for (const a of aisles) {                                              // two steps per row in each aisle
      const half = aw / 2 / row.midRadius, mid = row.innerRadius + d.row_depth_m / 2;
      parts.push(sector(row.innerRadius, mid, a - half, a + half, 0, row.topHeight - d.riser_m / 2, 0.008));
      parts.push(sector(mid, row.outerRadius, a - half, a + half, 0, row.topHeight, 0.008));
    }
    return merge(parts);
  });
  // ---- raised ring: the concourse behind the top row, the wall footing and the walkway round the outside, all at the height of the top row.
  //      Guests climb outside, so the entrance is level with the top row and nobody climbs once inside.
  const Pz = d.platform_height_m, Rp = platformOuterRadius(d), rSeatOut = seatingOuterRadius(d);
  const podiumParts = [sector(rSeatOut, Rp, seatFrom, seatTo, 0, Pz, 0.01), sector(Ro, Rp, seatTo, seatFrom + TAU, 0, Pz, 0.01)];
  const podium = merge(podiumParts);
  // stone kerb along the edge of the ring, left open in front of the stairs and where the ramp joins
  const outerStairs = outerStairSteps(d);
  const stairsDepth = outerStairs * d.outer_stairs_tread_m;
  const sh = d.outer_stairs_width_m / 2 / (Rp + stairsDepth / 2);
  const ramp = rampLayout(d);
  const trimParts: THREE.BufferGeometry[] = [sector(Rp - 0.1, Rp, Math.PI + sh, ramp.phiStart + TAU, Pz, Pz + 0.07), sector(Rp - 0.1, Rp, ramp.phiStart, ramp.phiEnd, Pz, Pz + 0.07)];
  const platformTrim = merge(trimParts);
  const platformInlay = new THREE.RingGeometry(Rp - 0.55, Rp - 0.47, 192); platformInlay.rotateX(-Math.PI / 2); platformInlay.translate(0, Pz + 0.012, 0);

  // outside stairs in front of the entrance (west): solid steps, with the top step running in under the ring
  const tread = d.outer_stairs_tread_m, riser = d.outer_stairs_riser_m, sw2 = d.outer_stairs_width_m / 2, cw2 = d.carpet_width_m / 2;
  const stairParts: THREE.BufferGeometry[] = [], carpetParts: THREE.BufferGeometry[] = [], railParts: THREE.BufferGeometry[] = [];
  for (let j = 1; j <= outerStairs; j++) {
    const x1 = -(Rp + (outerStairs - j) * tread), x0 = x1 - tread, hTop = Math.min(Pz, j * riser);
    stairParts.push(box([x0, j === outerStairs ? x1 + 0.7 : x1], [0, hTop], [-sw2, sw2], 0.01));
    if (j < outerStairs) {
      carpetParts.push(box([x0, x1], [hTop, hTop + 0.02], [-cw2, cw2]));                         // carpet on the tread
      carpetParts.push(box([x0 - 0.02, x0], [(j - 1) * riser, hTop + 0.02], [-cw2, cw2]));      // and up the riser
    }
  }
  // carpet from the top of the stairs across the ring and over the threshold, into the concourse
  carpetParts.push(box([-(Rp + tread), -(R - 0.7)], [Pz, Pz + 0.02], [-cw2, cw2]));
  // brass rails along both sides of the stairs, with posts
  const railH = d.rail_height_m;
  for (const z of [-sw2 + 0.06, sw2 - 0.06]) {
    railParts.push(beamGeo(new THREE.Vector3(-(Rp + outerStairs * tread), railH, z), new THREE.Vector3(-(Rp + tread), Pz + railH, z), 0.05, 0.05));
    for (let j = 1; j <= outerStairs; j += 3) { const xx = -(Rp + (outerStairs - j) * tread) - tread / 2; railParts.push(box([xx - 0.025, xx + 0.025], [Math.min(Pz, j * riser), Math.min(Pz, j * riser) + railH], [z - 0.025, z + 0.025])); }
  }
  const stairsOut = merge(stairParts);

  // the ramp: a long gentle slope along the outside of the ring, rising as it goes round, with its own carpet and rails
  const rampN = 120;
  const rampBody = arcRamp(ramp.rIn, ramp.rOut, ramp.phiStart, ramp.phiEnd, 0, Pz, rampN, null);
  const rcw = d.ramp_carpet_width_m;
  carpetParts.push(arcRamp(ramp.rCentre - rcw / 2, ramp.rCentre + rcw / 2, ramp.phiStart, ramp.phiEnd, 0.012, Pz + 0.012, rampN, 0.02));
  const rArc = Rp - 1.0;                                                                         // carpet path on the ring from the top of the ramp to the stairs
  carpetParts.push(radialBox(rArc - rcw / 2, ramp.rCentre + rcw / 2, rcw, Pz, Pz + 0.02, ramp.phiEnd));
  carpetParts.push(sector(rArc - rcw / 2, rArc + rcw / 2, ramp.phiEnd, Math.PI, Pz, Pz + 0.02));
  for (const r of [ramp.rIn + 0.04, ramp.rOut - 0.04]) {
    railParts.push(arcRamp(r - 0.025, r + 0.025, ramp.phiStart, ramp.phiEnd, railH, Pz + railH, rampN, 0.05));
    const posts = Math.ceil(ramp.length / 1.8);
    for (let k = 0; k <= posts; k++) {
      const phi = ramp.phiStart + ((ramp.phiEnd - ramp.phiStart) * k) / posts, yS = rampHeightAt(d, phi);
      railParts.push(box([r * Math.cos(phi) - 0.025, r * Math.cos(phi) + 0.025], [yS, yS + railH], [r * Math.sin(phi) - 0.025, r * Math.sin(phi) + 0.025]));
    }
  }
  const stageWall = sector(R, Ro, stage.from, stage.to, 0, Pz + plin, softR);                    // behind the stage the bare rammed earth wall comes down to the floor
  stageWall.translate(0, -Pz, 0); applyCylUV(stageWall, (stage.from + stage.to) / 2, Rm, tile); stageWall.translate(0, Pz, 0);

  // warm light strips along the front edge of every aisle step
  const strips: THREE.BufferGeometry[] = [];
  for (const row of rr) for (const a of aisles) {
    const half = (aw - 0.1) / 2 / row.midRadius, mid = row.innerRadius + d.row_depth_m / 2;
    strips.push(sector(mid - 0.05, mid, a - half, a + half, row.topHeight - d.riser_m / 2, row.topHeight - d.riser_m / 2 + 0.012));
    strips.push(sector(row.innerRadius, row.innerRadius + 0.05, a - half, a + half, row.topHeight - 0.012, row.topHeight));
  }
  const stepLights = merge(strips);

  const stageGeo = sector(d.stage_inner_radius_m, R - 0.02, stage.from, stage.to, 0, d.stage_height_m, 0.01);

  // ---- steps along both side edges of the stage (they are part of the stage), and a low ramp across the middle of its front
  const stH = d.stage_height_m, stRiser = d.stage_stair_riser_m, stTread = d.stage_stair_tread_m, nSteps = stageStairSteps(d);
  const stepParts: THREE.BufferGeometry[] = [];
  for (const [edge, side] of [[stage.from, -1], [stage.to, 1]] as const) for (let i = 1; i < nSteps; i++) {
    const top = stH - i * stRiser;
    const g = new THREE.BoxGeometry(d.arena_radius_m - 0.3 - d.stage_inner_radius_m, top, stTread + 0.01);
    g.translate((d.arena_radius_m - 0.3 + d.stage_inner_radius_m) / 2, top / 2, side * (i - 0.5) * stTread);
    g.rotateY(-edge);
    stepParts.push(g);
  }
  const stageSteps = merge(stepParts);
  const sr = stageRamp(d);
  const ramShape = new THREE.Shape([[sr.sBottom, 0.002], [sr.sTop + 0.05, stH], [sr.sTop + 0.05, 0.002]].map(([x, y]) => new THREE.Vector2(x, y)));
  const stageRampGeo = new THREE.ExtrudeGeometry(ramShape, { depth: sr.width, bevelEnabled: false });
  stageRampGeo.translate(0, 0, -sr.width / 2); stageRampGeo.rotateY(-sr.phi);

  // ---- toilet block on the raised ring, on the side away from the entrance, attached to the outside of the wall
  const tb = toiletBlock(d), tbBase = d.platform_height_m;
  const toiletWalls = sector(tb.rIn - 0.05, tb.rOut, tb.phiFrom, tb.phiTo, tbBase, tbBase + tb.height, 0.03);
  const toiletRoof = sector(tb.rIn - 0.05, tb.rOut + 0.3, tb.phiFrom - 0.012, tb.phiTo + 0.012, tbBase + tb.height, tbBase + tb.height + 0.16, 0.02);
  const doorHalf = d.toilet_door_width_m / 2 / tb.rOut;
  const toiletDoors = merge(tb.doors.map((a) => sector(tb.rOut - 0.02, tb.rOut + 0.05, a - doorHalf, a + doorHalf, tbBase, tbBase + 2.15, 0.01)));
  const toiletSigns = merge(tb.doors.map((a) => sector(tb.rOut - 0.02, tb.rOut + 0.07, a - 0.14 / tb.rOut, a + 0.14 / tb.rOut, tbBase + 2.3, tbBase + 2.58, 0.01)));

  // ---- seats (instanced, facing the centre). Ordered by row so rows can be revealed one by one.
  const list = seats(d);
  const sw = d.seat_width_m, half = sw / 2 - 0.02;
  const seatLeather = merge([box([-0.2, 0.2], [0.38, 0.46], [-half, half], 0.02), box([-0.25, -0.19], [0.46, 0.92], [-half, half], 0.02)]);
  const seatTimber = merge([box([-0.2, 0.2], [0.46, 0.6], [-half - 0.03, -half]), box([-0.2, 0.2], [0.46, 0.6], [half, half + 0.03]), box([-0.14, 0.14], [0, 0.38], [-0.08, 0.08])]);
  const seatMatrices = list.map((s) => { const m = new THREE.Matrix4().makeRotationY(-(s.phi + Math.PI)); m.setPosition(s.x, s.y, s.z); return m; });
  const seatRowCounts = rr.map((row) => list.filter((s) => s.row <= row.index).length);

  // ---- timber slat ceiling under the roof, with a dark backing so the roof frame is never seen from the seats
  const rc0 = R - 0.15, rc1 = 1.0;
  const ceilingBacking = new THREE.CylinderGeometry(rc1, rc0, d.ceiling_centre_height_m - d.ceiling_edge_height_m, 128, 1, true);
  ceilingBacking.translate(0, (d.ceiling_centre_height_m + d.ceiling_edge_height_m) / 2 - 0.03, 0);
  const ceilingSlatGeo = new THREE.BoxGeometry(1, 0.05, d.ceiling_slat_width_m);
  const ceilingSlatMatrices: THREE.Matrix4[] = [];
  for (let i = 0; i < d.ceiling_slat_count; i++) {
    const phi = (i * TAU) / d.ceiling_slat_count, c = Math.cos(phi), s = Math.sin(phi);
    const A = new THREE.Vector3(rc0 * c, ceilingY(d, rc0) - 0.06, rc0 * s), B = new THREE.Vector3(rc1 * c, ceilingY(d, rc1) - 0.06, rc1 * s);
    ceilingSlatMatrices.push(beamMatrix(A.clone().add(B).multiplyScalar(0.5), B.clone().sub(A), phi));
  }
  const ringStrips: THREE.BufferGeometry[] = [];
  for (const r of [3.5, 6.5, 9.5, 12.5]) {
    const g = new THREE.CylinderGeometry(r - 0.14, r + 0.14, 0.07, 96, 1, true);
    g.translate(0, ceilingY(d, r) - 0.09, 0);
    ringStrips.push(g);
  }
  const ceilingRings = merge(ringStrips);
  const brassRing = new THREE.TorusGeometry(1.0, 0.07, 10, 64); brassRing.rotateX(Math.PI / 2); brassRing.translate(0, ceilingY(d, rc1) - 0.08, 0);
  const oculusGlow = new THREE.CircleGeometry(0.93, 48); oculusGlow.rotateX(Math.PI / 2); oculusGlow.translate(0, ceilingY(d, rc1) - 0.05, 0);
  const coveLight = new THREE.TorusGeometry(R - 0.4, 0.05, 6, 160); coveLight.rotateX(Math.PI / 2); coveLight.translate(0, d.ceiling_edge_height_m - 0.1, 0);
  const stems: THREE.BufferGeometry[] = [], bulbs: THREE.BufferGeometry[] = [];
  for (const [r, n] of [[3.0, 12], [5.5, 18]] as const) for (let i = 0; i < n; i++) {
    const phi = (i * TAU) / n + (r === 5.5 ? 0.17 : 0), len = 0.5 + (i % 3) * 0.3, cy = ceilingY(d, r) - 0.08;
    const stem = new THREE.CylinderGeometry(0.008, 0.008, len, 5); stem.translate(r * Math.cos(phi), cy - len / 2, r * Math.sin(phi)); stems.push(stem);
    const bulb = new THREE.SphereGeometry(0.075, 10, 8); bulb.translate(r * Math.cos(phi), cy - len, r * Math.sin(phi)); bulbs.push(bulb);
  }
  const lightPositions: [number, number, number][] = Array.from({ length: 6 }, (_, i) => { const phi = (i * TAU) / 6 + 0.3; return [9 * Math.cos(phi), ceilingY(d, 9) - 0.7, 9 * Math.sin(phi)]; });

  const earthMerged = merge(earth);
  const lifts = Math.ceil((H - plin) / p.lift_height_m);

  // Everything above the floor of the building (wall, roof, ceiling, doors) was made with the concourse floor at height 0.
  // Lift it onto the raised ring. The seating, stage and arena floor keep their own heights, below the concourse.
  const Y0 = Pz, T = new THREE.Matrix4().makeTranslation(0, Y0, 0);
  const lift = (g: THREE.BufferGeometry) => { g.translate(0, Y0, 0); return g; };
  const up = (ms: THREE.Matrix4[]) => ms.map((m) => m.clone().premultiply(T));

  return {
    entranceDoors, earth: lift(earthMerged), plinth: lift(plinth), footing, bondBeam: lift(bondBeam), glass: lift(merge(glass)), frames: lift(merge(frames)), roofCone: lift(roofCone), fascia: lift(fascia),
    rafterGeo, rafterMatrices: up(rafterMatrices), compressionRing: lift(compressionRing), plasterSkin: lift(merge(plaster)), slatGeo, slatMatrices: up(slatMatrices), floor, inlay, tierRows,
    podium, platformTrim, platformInlay, stairsOut, ramp: rampBody, rails: merge(railParts), carpet: merge(carpetParts), stageWall, stage: stageGeo, stageSteps, stageRamp: stageRampGeo, toiletWalls, toiletRoof, toiletDoors, toiletSigns, stepLights,
    seatLeather, seatTimber, seatMatrices, seatRowCounts, ceilingBacking: lift(ceilingBacking), ceilingSlatGeo, ceilingSlatMatrices: up(ceilingSlatMatrices), ceilingRings: lift(ceilingRings),
    brassRing: lift(brassRing), oculusGlow: lift(oculusGlow), coveLight: lift(coveLight), pendantStems: lift(merge(stems)), pendantBulbs: lift(merge(bulbs)),
    lightPositions: lightPositions.map(([x, y, z]) => [x, y + Y0, z] as [number, number, number]), eaveY: H + Y0, baseY: Y0 + plin, platformY: Pz, seatCount: list.length, liftsTotal: lifts,
  };
}

/** Curved forms round one lift, 1.5 m of wall long, centred on angle 0. Moved round the wall in the build animation. */
export function buildFormwork(d: HallDims): THREE.BufferGeometry {
  const R = d.internal_radius_m, Ro = R + d.wall_thickness_m, Rm = (R + Ro) / 2, a = 1.5 / Rm;
  const parts = [sector(R - 0.08, R - 0.02, -a / 2, a / 2, 0, 0.6), sector(Ro + 0.02, Ro + 0.08, -a / 2, a / 2, 0, 0.6)];
  for (const k of [-1, 0, 1]) parts.push(radialBox(R - 0.08, Ro + 0.08, 0.05, 0.5, 0.58, (k * a) / 3));
  return merge(parts);
}

/** Section through a wall (cutaway): footing, stem wall with keyway, rammed lifts, timber bond beam. Cut face looks towards +z. */
export function buildWallSection(d: HallDims, p: Palette) {
  const t = d.wall_thickness_m, H = d.wall_height_m, plin = d.plinth_height_m, fd = d.footing_depth_m, fw = d.footing_width_m, bb = d.bond_beam_depth_m;
  const z: Range = [-0.6, 0.6];
  const keyW = 0.15, keyD = 0.05; // illustrative keyway, near the NMAC minimum (6 in wide, 2 in deep)
  const earth = merge([box([-t / 2, t / 2], [plin, H], z, 0.03)]);
  applyWorldUV(earth, p.tile_size_m, 0.45);
  const stem = merge([box([-t / 2, -keyW / 2], [0, plin], z), box([keyW / 2, t / 2], [0, plin], z), box([-keyW / 2, keyW / 2], [0, plin - keyD], z)]);
  applyWorldUV(stem, 0.9);
  return {
    earth,
    stem,
    footing: merge([box([-fw / 2, fw / 2], [-fd, 0], z)]),
    soil: merge([box([-1.4, -fw / 2], [-fd - 0.25, 0], z), box([fw / 2, 1.4], [-fd - 0.25, 0], z), box([-fw / 2, fw / 2], [-fd - 0.25, -fd], z)]),
    timber: merge([box([-t / 2, t / 2], [H, H + bb], z)]),
    labelPositions: {
      footing: [fw / 2 + 0.15, -fd / 2, 0.62] as [number, number, number],
      "stem-wall": [t / 2 + 0.15, plin / 2, 0.62] as [number, number, number],
      lifts: [t / 2 + 0.15, 2.4, 0.62] as [number, number, number],
      "bond-beam": [t / 2 + 0.15, H + bb / 2, 0.62] as [number, number, number],
      "outer-face": [t / 2 + 0.02, 3.6, 0.62] as [number, number, number],
    } as Record<string, [number, number, number]>,
  };
}
