// Procedural broadleaf trees: a tapering trunk, a few branches, and a canopy made of many crossed leaf cards (a leaf-cluster texture with alpha),
// over a dark inner core so the canopy has depth and is not hollow. Seeded, so the same trees appear every time.
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

export function rng(seed: number) {
  let s = (seed >>> 0) || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}

export interface TreeSpec { x: number; z: number; y?: number; height: number; spread: number; trunkR: number; leaves: number; leafSize: number; seed: number; lean?: number; hue?: number }
export interface TreeGeo { bark: THREE.BufferGeometry[]; leaves: THREE.BufferGeometry[]; core: THREE.BufferGeometry[] }

const UP = new THREE.Vector3(0, 1, 0);

/** A tapering limb from a to b. UV runs round the limb and along it so a bark texture can be laid on it. */
function limb(a: THREE.Vector3, b: THREE.Vector3, r0: number, r1: number): THREE.BufferGeometry {
  const dir = b.clone().sub(a), len = dir.length();
  const g = new THREE.CylinderGeometry(r1, r0, len, 9, 3);
  const uv = g.attributes.uv!; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * Math.max(1, r0 * 14), uv.getY(i) * len / 1.2);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, dir.clone().normalize()));
  const mid = a.clone().add(b).multiplyScalar(0.5);
  g.translate(mid.x, mid.y, mid.z);
  return g;
}

/**
 * A broadleaf tree: a trunk that flares at the foot and leans a little, branches that fork, and a canopy built from separate leaf clumps at the ends of the branches,
 * so the silhouette is lumpy and uneven like a real tree. Each clump has its own shade of green and is lighter on top.
 */
export function buildTree(t: TreeSpec, out: TreeGeo) {
  const r = rng(t.seed), y0 = t.y ?? 0;
  const trunkH = t.height * (0.36 + r() * 0.08);
  const lean = (t.lean ?? 0.5) * (r() - 0.5), az0 = r() * Math.PI * 2;
  const base = new THREE.Vector3(t.x, y0, t.z);
  const mid1 = new THREE.Vector3(t.x + Math.cos(az0) * lean * 0.3, y0 + trunkH * 0.5, t.z + Math.sin(az0) * lean * 0.3);
  const top = new THREE.Vector3(t.x + Math.cos(az0) * lean, y0 + trunkH, t.z + Math.sin(az0) * lean);
  out.bark.push(limb(base, mid1, t.trunkR * 1.12, t.trunkR * 0.82), limb(mid1, top, t.trunkR * 0.82, t.trunkR * 0.55));
  for (let i = 0; i < 5; i++) {                                                  // buttress roots
    const a = (i / 5) * Math.PI * 2 + r(), L = t.trunkR * (2.2 + r() * 1.4);
    out.bark.push(limb(new THREE.Vector3(t.x + Math.cos(a) * t.trunkR * 0.5, y0 + 0.45, t.z + Math.sin(a) * t.trunkR * 0.5), new THREE.Vector3(t.x + Math.cos(a) * L, y0, t.z + Math.sin(a) * L), t.trunkR * 0.32, t.trunkR * 0.1));
  }
  const nb = 6 + Math.floor(r() * 3), clumps: { c: THREE.Vector3; rad: THREE.Vector3; tint: number }[] = [];
  const canopyH = t.height - trunkH;
  for (let i = 0; i < nb; i++) {
    const az = (i / nb) * Math.PI * 2 + r() * 0.7, el = 0.55 + r() * 0.6, L = t.spread * (0.55 + r() * 0.5);
    const start = new THREE.Vector3(top.x, y0 + trunkH * (0.78 + r() * 0.22), top.z);
    const end = start.clone().add(new THREE.Vector3(Math.cos(az) * Math.cos(el) * L, Math.sin(el) * L * 0.95, Math.sin(az) * Math.cos(el) * L));
    const knee = start.clone().lerp(end, 0.55).add(new THREE.Vector3((r() - 0.5) * L * 0.25, (r() - 0.5) * L * 0.2, (r() - 0.5) * L * 0.25));
    out.bark.push(limb(start, knee, t.trunkR * 0.4, t.trunkR * 0.24), limb(knee, end, t.trunkR * 0.24, t.trunkR * 0.1));
    const fork = end.clone().add(new THREE.Vector3((r() - 0.5) * L * 0.5, L * 0.3, (r() - 0.5) * L * 0.5));
    out.bark.push(limb(end, fork, t.trunkR * 0.1, t.trunkR * 0.05));
    for (const p of [end, fork]) clumps.push({ c: p.clone(), rad: new THREE.Vector3(t.spread * (0.42 + r() * 0.24), canopyH * (0.22 + r() * 0.12), t.spread * (0.42 + r() * 0.24)), tint: 0.82 + r() * 0.3 });
  }
  clumps.push({ c: new THREE.Vector3(top.x, y0 + trunkH + canopyH * 0.62, top.z), rad: new THREE.Vector3(t.spread * 0.6, canopyH * 0.3, t.spread * 0.6), tint: 1.05 });
  for (const cl of clumps) {                                                     // a dark, rough core in each clump, so the canopy has depth
    const core = new THREE.IcosahedronGeometry(0.6, 1); core.scale(cl.rad.x * 0.7, cl.rad.y * 0.7, cl.rad.z * 0.7); core.translate(cl.c.x, cl.c.y, cl.c.z); out.core.push(core);
  }
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], col: number[] = [];
  const p = new THREE.Vector3(), n = new THREE.Vector3(), u = new THREE.Vector3(), v = new THREE.Vector3(), w = new THREE.Vector3();
  const per = Math.max(8, Math.floor(t.leaves / clumps.length));
  const hue = t.hue ?? 0;
  for (const cl of clumps) for (let i = 0; i < per; i++) {
    do { p.set(r() * 2 - 1, r() * 2 - 1, r() * 2 - 1); } while (p.lengthSq() > 1);
    p.multiplyScalar(0.6 + 0.4 * Math.cbrt(r()));
    const c = new THREE.Vector3(cl.c.x + p.x * cl.rad.x, cl.c.y + p.y * cl.rad.y, cl.c.z + p.z * cl.rad.z);
    n.copy(p).normalize().add(new THREE.Vector3(0, 0.6, 0)).normalize();         // shading normal: outwards and up
    const size = t.leafSize * (0.65 + r() * 0.8), lightTop = 0.9 + 0.2 * clamp01((p.y + 1) / 2);
    const tint = cl.tint * lightTop * (0.92 + r() * 0.16);
    for (let k = 0; k < 2; k++) {
      w.set(r() - 0.5, r() * 0.9 - 0.15, r() - 0.5).normalize();
      u.crossVectors(w, UP).normalize(); if (u.lengthSq() < 0.01) u.set(1, 0, 0);
      v.crossVectors(u, w).normalize();
      const ang = r() * Math.PI * 2, ca = Math.cos(ang), sa = Math.sin(ang);
      const ux = u.clone().multiplyScalar(ca * size / 2).add(v.clone().multiplyScalar(sa * size / 2));
      const vx = v.clone().multiplyScalar(ca * size / 2).sub(u.clone().multiplyScalar(sa * size / 2));
      const q = [[-1, -1, 0, 0], [1, -1, 1, 0], [1, 1, 1, 1], [-1, 1, 0, 1]].map(([a, b, tu, tv]) => ({ P: c.clone().addScaledVector(ux, a!).addScaledVector(vx, b!), tu: tu!, tv: tv! }));
      for (const idx of [0, 1, 2, 0, 2, 3]) { const Q = q[idx]!; pos.push(Q.P.x, Q.P.y, Q.P.z); nor.push(n.x, n.y, n.z); uv.push(Q.tu, Q.tv); col.push(tint * (1 + hue * 0.0), tint, tint * (1 - hue * 0.0)); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  out.leaves.push(g);
}
const clamp01 = (x: number) => Math.max(0, Math.min(1, x));

export function mergeTree(list: THREE.BufferGeometry[]): THREE.BufferGeometry {
  if (!list.length) return new THREE.BufferGeometry();
  const flat = list.map((g) => { const f = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(f.attributes)) if (!["position", "normal", "uv", "color"].includes(k)) f.deleteAttribute(k); if (!f.attributes.uv) f.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(f.attributes.position!.count * 2), 2)); return f; });
  const anyColour = flat.some((g) => g.attributes.color);
  if (anyColour) for (const g of flat) if (!g.attributes.color) g.setAttribute("color", new THREE.BufferAttribute(new Float32Array(g.attributes.position!.count * 3).fill(1), 3));
  return mergeGeometries(flat, false)!;
}

/** A leaf-cluster texture with a transparent background: several twigs, each with pairs of pointed leaves with a midrib, in a range of greens. */
export function leafTexture(): THREE.CanvasTexture {
  const S = 512, c = document.createElement("canvas"); c.width = c.height = S;
  const g = c.getContext("2d")!, r = rng(24681);
  g.clearRect(0, 0, S, S);
  const greens = [[96, 38, 22], [98, 42, 28], [92, 40, 33], [88, 44, 38], [104, 36, 26]];
  const leaf = (x: number, y: number, ang: number, len: number, wid: number) => {
    const [h, s, l] = greens[Math.floor(r() * greens.length)]!, lj = (r() - 0.5) * 8;
    g.save(); g.translate(x, y); g.rotate(ang);
    const grd = g.createLinearGradient(0, -wid, 0, wid); grd.addColorStop(0, `hsl(${h},${s}%,${l + lj + 7}%)`); grd.addColorStop(1, `hsl(${h},${s + 4}%,${l + lj - 6}%)`);
    g.fillStyle = grd; g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(len * 0.25, -wid * 1.1, len * 0.72, -wid * 0.8, len, 0); g.bezierCurveTo(len * 0.72, wid * 0.8, len * 0.25, wid * 1.1, 0, 0); g.fill();
    g.strokeStyle = `hsla(${h},${s}%,${l + 16}%,0.55)`; g.lineWidth = 1.1; g.beginPath(); g.moveTo(0, 0); g.lineTo(len * 0.95, 0); g.stroke();
    g.strokeStyle = `hsla(${h},${s}%,${l - 12}%,0.4)`; g.lineWidth = 0.8; g.stroke();
    g.restore();
  };
  for (let t = 0; t < 7; t++) {                                                 // twigs
    const x0 = 60 + r() * (S - 120), y0 = S - 30 - r() * 60, a = -Math.PI / 2 + (r() - 0.5) * 1.1, L = 190 + r() * 150;
    g.strokeStyle = "#4a3a24"; g.lineWidth = 3; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x0 + Math.cos(a) * L, y0 + Math.sin(a) * L); g.stroke();
    for (let k = 1; k < 9; k++) {
      const f = k / 9, px = x0 + Math.cos(a) * L * f, py = y0 + Math.sin(a) * L * f, size = 62 - 22 * f + r() * 10;
      leaf(px, py, a + 0.75 + (r() - 0.5) * 0.3, size, size * 0.3); leaf(px, py, a - 0.75 + (r() - 0.5) * 0.3, size, size * 0.3);
    }
    leaf(x0 + Math.cos(a) * L, y0 + Math.sin(a) * L, a, 52, 15);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8; tex.generateMipmaps = true;
  return tex;
}

// ---------------------------------------------------------------------------------------------------------------------
// Date palms: a slender curved trunk and a crown of arching fronds (ribbons that carry a feather texture with transparent gaps)
// ---------------------------------------------------------------------------------------------------------------------
export interface PalmGeo { trunk: THREE.BufferGeometry[]; fronds: THREE.BufferGeometry[] }
export function buildPalm(x: number, z: number, height: number, seed: number, out: PalmGeo, scale = 1) {
  const r = rng(seed), lean = (r() - 0.5) * 0.9, az0 = r() * Math.PI * 2;
  const segs = 5, pts: THREE.Vector3[] = [];
  for (let i = 0; i <= segs; i++) { const t = i / segs; pts.push(new THREE.Vector3(x + Math.cos(az0) * lean * t * t, height * t, z + Math.sin(az0) * lean * t * t)); }
  for (let i = 0; i < segs; i++) out.trunk.push(limb(pts[i]!, pts[i + 1]!, 0.19 - 0.05 * (i / segs), 0.19 - 0.05 * ((i + 1) / segs)));
  const top = pts[segs]!, pos: number[] = [], nor: number[] = [], uv: number[] = [];
  const n = 17;
  for (let i = 0; i < n; i++) {
    const az = (i / n) * Math.PI * 2 + r() * 0.3, e0 = 1.05 - (i % 3) * 0.32 + (r() - 0.5) * 0.15, L = (2.9 + r() * 0.9) * scale, N = 7;
    const dir = new THREE.Vector3(Math.cos(az), 0, Math.sin(az));
    const P = (s: number) => top.clone().addScaledVector(dir, s * L * Math.cos(e0)).add(new THREE.Vector3(0, s * L * Math.sin(e0) - 1.1 * s * s * L * 0.55, 0));
    const side = new THREE.Vector3(-Math.sin(az), 0, Math.cos(az));
    for (let k = 0; k < N; k++) {
      const s0 = k / N, s1 = (k + 1) / N, w0 = 0.62 * (1 - 0.82 * s0), w1 = 0.62 * (1 - 0.82 * s1);
      const a = P(s0), b = P(s1);
      const q = [[a.clone().addScaledVector(side, -w0 / 2), 0, s0], [a.clone().addScaledVector(side, w0 / 2), 1, s0], [b.clone().addScaledVector(side, w1 / 2), 1, s1], [b.clone().addScaledVector(side, -w1 / 2), 0, s1]] as const;
      for (const idx of [0, 1, 2, 0, 2, 3]) { const Q = q[idx]!; pos.push(Q[0].x, Q[0].y, Q[0].z); nor.push(0, 1, 0); uv.push(Q[1], Q[2]); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  out.fronds.push(g);
}

/** A palm frond: a curved midrib with many narrow, slightly drooping leaflets, transparent between them. */
export function frondTexture(): THREE.CanvasTexture {
  const W = 256, H = 512, c = document.createElement("canvas"); c.width = W; c.height = H;
  const g = c.getContext("2d")!, r = rng(777);
  g.clearRect(0, 0, W, H);
  g.strokeStyle = "#5b6e32"; g.lineWidth = 5; g.beginPath(); g.moveTo(W / 2, H); g.lineTo(W / 2, 0); g.stroke();
  for (let y = 14; y < H - 6; y += 6) {
    const span = (W / 2 - 6) * (0.45 + 0.55 * Math.sin(Math.PI * Math.min(1, (y / H) * 1.05)) ** 0.6) * (0.88 + r() * 0.12);
    for (const sgn of [-1, 1]) {
      const h = 88 + r() * 14, l = 26 + (y / H) * 14 + r() * 8;
      g.strokeStyle = `hsl(${h},${40 + r() * 8}%,${l}%)`; g.lineWidth = 2.6 + r() * 1.2; g.lineCap = "round";
      g.beginPath(); g.moveTo(W / 2, y); g.quadraticCurveTo(W / 2 + sgn * span * 0.6, y - 12 - r() * 4, W / 2 + sgn * span, y + 8 + r() * 10); g.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  return tex;
}

/**
 * A tree pit: the tree stands in a bed of soil with a low border ring, never straight out of paving. Returns the height of the soil, where the trunk starts.
 * `ring` false gives only a mound of soil (for a tree on a lawn or on open ground).
 */
export function treePit(x: number, z: number, r: number, y0: number, h: number, out: { soil: THREE.BufferGeometry[]; ring: THREE.BufferGeometry[] }, ring = true): number {
  const top = y0 + h * 0.8;
  const soil = new THREE.CylinderGeometry(r - 0.06, r - 0.02, top - y0 + 0.25, 20); soil.translate(x, (top + y0 - 0.25) / 2, z); out.soil.push(soil);
  if (ring) {
    const prof = [[r - 0.14, y0 - 0.1], [r, y0 - 0.1], [r, y0 + h], [r - 0.14, y0 + h], [r - 0.14, y0 - 0.1]].map(([a, b]) => new THREE.Vector2(a, b));
    const lathe = new THREE.LatheGeometry(prof, 24); lathe.translate(x, 0, z); out.ring.push(lathe);
  }
  return top;
}
