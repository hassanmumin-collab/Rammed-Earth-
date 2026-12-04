// Procedural broadleaf trees: a tapering trunk, a few branches, and a canopy made of many crossed leaf cards (a leaf-cluster texture with alpha),
// over a dark inner core so the canopy has depth and is not hollow. Seeded, so the same trees appear every time.
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

export function rng(seed: number) {
  let s = (seed >>> 0) || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}

export interface TreeSpec { x: number; z: number; height: number; spread: number; trunkR: number; leaves: number; leafSize: number; seed: number; lean?: number }
export interface TreeGeo { bark: THREE.BufferGeometry[]; leaves: THREE.BufferGeometry[]; core: THREE.BufferGeometry[] }

const UP = new THREE.Vector3(0, 1, 0);

function limb(a: THREE.Vector3, b: THREE.Vector3, r0: number, r1: number): THREE.BufferGeometry {
  const dir = b.clone().sub(a), len = dir.length();
  const g = new THREE.CylinderGeometry(r1, r0, len, 7, 1);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, dir.clone().normalize()));
  const mid = a.clone().add(b).multiplyScalar(0.5);
  g.translate(mid.x, mid.y, mid.z);
  return g;
}

export function buildTree(t: TreeSpec, out: TreeGeo) {
  const r = rng(t.seed);
  const trunkH = t.height * (0.4 + r() * 0.06);
  const lean = (t.lean ?? 0.25) * (r() - 0.5);
  const base = new THREE.Vector3(t.x, 0, t.z), top = new THREE.Vector3(t.x + lean, trunkH, t.z + lean * 0.5);
  out.bark.push(limb(base, top, t.trunkR, t.trunkR * 0.55));
  // a flared foot so the trunk does not look like a pole stuck in the ground
  const foot = new THREE.CylinderGeometry(t.trunkR * 1.05, t.trunkR * 1.5, 0.35, 8); foot.translate(t.x, 0.17, t.z); out.bark.push(foot);
  const nb = 5 + Math.floor(r() * 3);
  const centre = new THREE.Vector3(top.x, trunkH + (t.height - trunkH) * 0.5, top.z);
  const radii = new THREE.Vector3(t.spread, (t.height - trunkH) * 0.55, t.spread);
  for (let i = 0; i < nb; i++) {
    const az = (i / nb) * Math.PI * 2 + r() * 0.8, el = 0.7 + r() * 0.5, L = t.spread * (0.6 + r() * 0.35);
    const start = new THREE.Vector3(top.x, trunkH * (0.72 + r() * 0.28), top.z);
    const end = start.clone().add(new THREE.Vector3(Math.cos(az) * Math.cos(el) * L, Math.sin(el) * L * 0.9, Math.sin(az) * Math.cos(el) * L));
    out.bark.push(limb(start, end, t.trunkR * 0.42, t.trunkR * 0.14));
    if (r() > 0.3) { const mid = start.clone().lerp(end, 0.6), end2 = mid.clone().add(new THREE.Vector3((r() - 0.5) * L * 0.7, L * 0.35, (r() - 0.5) * L * 0.7)); out.bark.push(limb(mid, end2, t.trunkR * 0.16, t.trunkR * 0.07)); }
  }
  // dark core inside the canopy
  for (let i = 0; i < 4; i++) {
    const c = new THREE.IcosahedronGeometry(0.55, 1);
    c.scale(radii.x * (0.55 + r() * 0.2), radii.y * (0.6 + r() * 0.2), radii.z * (0.55 + r() * 0.2));
    c.translate(centre.x + (r() - 0.5) * radii.x * 0.7, centre.y + (r() - 0.4) * radii.y * 0.5, centre.z + (r() - 0.5) * radii.z * 0.7);
    out.core.push(c);
  }
  // leaf cards
  const pos: number[] = [], nor: number[] = [], uv: number[] = [];
  const p = new THREE.Vector3(), n = new THREE.Vector3(), u = new THREE.Vector3(), v = new THREE.Vector3(), w = new THREE.Vector3();
  for (let i = 0; i < t.leaves; i++) {
    do { p.set(r() * 2 - 1, r() * 2 - 1, r() * 2 - 1); } while (p.lengthSq() > 1);
    p.multiplyScalar(0.55 + 0.45 * Math.cbrt(r()));                        // more leaves towards the outside of the canopy
    const c = new THREE.Vector3(centre.x + p.x * radii.x, centre.y + p.y * radii.y, centre.z + p.z * radii.z);
    n.copy(p).normalize().add(new THREE.Vector3(0, 0.55, 0)).normalize();   // shading normal: outwards and up, so the canopy shades smoothly
    const size = t.leafSize * (0.7 + r() * 0.7);
    for (let k = 0; k < 2; k++) {                                          // two crossed cards
      w.set(r() - 0.5, r() * 0.8 - 0.1, r() - 0.5).normalize();
      u.crossVectors(w, UP).normalize(); if (u.lengthSq() < 0.01) u.set(1, 0, 0);
      v.crossVectors(u, w).normalize();
      const ang = r() * Math.PI * 2, ca = Math.cos(ang), sa = Math.sin(ang);
      const ux = u.clone().multiplyScalar(ca * size / 2).add(v.clone().multiplyScalar(sa * size / 2));
      const vx = v.clone().multiplyScalar(ca * size / 2).sub(u.clone().multiplyScalar(sa * size / 2));
      const q = [[-1, -1, 0, 0], [1, -1, 1, 0], [1, 1, 1, 1], [-1, 1, 0, 1]].map(([a, b, tu, tv]) => ({ P: c.clone().addScaledVector(ux, a!).addScaledVector(vx, b!), tu: tu!, tv: tv! }));
      for (const idx of [0, 1, 2, 0, 2, 3]) { const Q = q[idx]!; pos.push(Q.P.x, Q.P.y, Q.P.z); nor.push(n.x, n.y, n.z); uv.push(Q.tu, Q.tv); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  out.leaves.push(g);
}

export function mergeTree(list: THREE.BufferGeometry[]): THREE.BufferGeometry {
  if (!list.length) return new THREE.BufferGeometry();
  const flat = list.map((g) => { const f = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(f.attributes)) if (!["position", "normal", "uv"].includes(k)) f.deleteAttribute(k); if (!f.attributes.uv) f.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(f.attributes.position!.count * 2), 2)); return f; });
  return mergeGeometries(flat, false)!;
}

/** A sprig-and-leaves texture with transparent background, drawn on a canvas in the browser. */
export function leafTexture(): THREE.CanvasTexture {
  const S = 256, c = document.createElement("canvas"); c.width = c.height = S;
  const g = c.getContext("2d")!, r = rng(12345);
  g.clearRect(0, 0, S, S);
  const greens = ["#2f5a22", "#3d6b2a", "#4b7c31", "#5a8d3a", "#6b9d45", "#7fae52", "#365f26"];
  for (let i = 0; i < 150; i++) {
    const x = 18 + r() * (S - 36), y = 18 + r() * (S - 36), len = 16 + r() * 18, wid = 5 + r() * 6, ang = r() * Math.PI * 2;
    g.save(); g.translate(x, y); g.rotate(ang);
    g.fillStyle = greens[Math.floor(r() * greens.length)]!;
    g.beginPath(); g.ellipse(0, 0, len / 2, wid / 2, 0, 0, Math.PI * 2); g.fill();
    g.strokeStyle = "rgba(255,255,220,0.25)"; g.lineWidth = 1; g.beginPath(); g.moveTo(-len / 2, 0); g.lineTo(len / 2, 0); g.stroke();
    g.restore();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4; tex.generateMipmaps = true;
  return tex;
}

// ---------------------------------------------------------------------------------------------------------------------
// Date palms: a slender curved trunk and a crown of arching fronds (ribbons that carry a feather texture with transparent gaps)
// ---------------------------------------------------------------------------------------------------------------------
export interface PalmGeo { trunk: THREE.BufferGeometry[]; fronds: THREE.BufferGeometry[] }
export function buildPalm(x: number, z: number, height: number, seed: number, out: PalmGeo) {
  const r = rng(seed), lean = (r() - 0.5) * 0.9, az0 = r() * Math.PI * 2;
  const segs = 5, pts: THREE.Vector3[] = [];
  for (let i = 0; i <= segs; i++) { const t = i / segs; pts.push(new THREE.Vector3(x + Math.cos(az0) * lean * t * t, height * t, z + Math.sin(az0) * lean * t * t)); }
  for (let i = 0; i < segs; i++) out.trunk.push(limb(pts[i]!, pts[i + 1]!, 0.19 - 0.05 * (i / segs), 0.19 - 0.05 * ((i + 1) / segs)));
  const top = pts[segs]!, pos: number[] = [], nor: number[] = [], uv: number[] = [];
  const n = 17;
  for (let i = 0; i < n; i++) {
    const az = (i / n) * Math.PI * 2 + r() * 0.3, e0 = 1.05 - (i % 3) * 0.32 + (r() - 0.5) * 0.15, L = 2.9 + r() * 0.9, N = 7;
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

/** A feather-shaped frond texture: a central rib with slanting leaflets, transparent between them. */
export function frondTexture(): THREE.CanvasTexture {
  const W = 128, H = 256, c = document.createElement("canvas"); c.width = W; c.height = H;
  const g = c.getContext("2d")!, r = rng(777);
  g.clearRect(0, 0, W, H);
  g.strokeStyle = "#4a6b2a"; g.lineWidth = 3; g.beginPath(); g.moveTo(W / 2, H); g.lineTo(W / 2, 0); g.stroke();
  for (let y = 6; y < H - 4; y += 7) {
    const span = (W / 2 - 4) * (1 - (1 - y / H) * 0.0) * (0.55 + 0.45 * (y / H));
    for (const sgn of [-1, 1]) {
      g.strokeStyle = ["#3e6a24", "#4f7d2e", "#5f8c36", "#6f9a40"][Math.floor(r() * 4)]!; g.lineWidth = 4.5;
      g.beginPath(); g.moveTo(W / 2, y); g.lineTo(W / 2 + sgn * span, y - 20 - r() * 6); g.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  return tex;
}
