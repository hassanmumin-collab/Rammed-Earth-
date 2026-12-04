import * as THREE from "three";

/**
 * A parked car built from real proportions rather than two boxes: a side profile (bonnet, windscreen rake, roof, rear window, boot) extruded across the
 * width with a bevel, a separate glass house with a roof panel, wheel arches, tyres with alloy wheels, bumpers, grille, head and tail lamps, mirrors and a plate.
 * Two bodies: a saloon and a taller estate/SUV. The front points towards -z unless `flip` is set. `add` receives a material key and a geometry.
 */
export interface CarKind { length: number; width: number; belt: number; roof: number; wheelbase: [number, number]; r: number; suv: boolean }
export const CAR_KINDS: CarKind[] = [
  { length: 4.65, width: 1.84, belt: 0.98, roof: 1.45, wheelbase: [0.95, 3.72], r: 0.34, suv: false },
  { length: 4.55, width: 1.9, belt: 1.08, roof: 1.68, wheelbase: [0.95, 3.65], r: 0.38, suv: true },
];

function extrudeSide(shape: THREE.Shape, w: number, bevel: number): THREE.BufferGeometry {
  const g = new THREE.ExtrudeGeometry(shape, { depth: w - 2 * bevel, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2, curveSegments: 10 });
  g.translate(0, 0, bevel);
  g.rotateY(-Math.PI / 2);                    // length along +z, width along x (centred below)
  g.translate(w / 2, 0, 0);
  return g;
}

export function buildCar(add: (key: string, g: THREE.BufferGeometry) => void, key: string, k: CarKind, cx: number, cz: number, flip: boolean) {
  const { length: L, width: W, belt, roof, r } = k;
  const out: [string, THREE.BufferGeometry][] = [];
  const put = (key2: string, g: THREE.BufferGeometry) => out.push([key2, g]);

  // lower body: nose, bonnet, doors, boot, with a gentle shoulder line
  const lo = 0.3, nose = k.suv ? 0.72 : 0.64, hood = k.suv ? 0.95 : 0.86, tail = k.suv ? belt : 0.92;
  const body = new THREE.Shape();
  body.moveTo(0.1, lo); body.lineTo(0.0, lo + 0.12); body.quadraticCurveTo(-0.02, nose, 0.16, nose + 0.06);
  body.quadraticCurveTo(0.7, hood, 1.35, hood + 0.04); body.lineTo(1.45, belt); body.lineTo(L - 0.95, belt);
  body.lineTo(L - 0.3, tail); body.quadraticCurveTo(L + 0.0, tail - 0.04, L, tail - 0.2); body.lineTo(L, lo + 0.12); body.quadraticCurveTo(L, lo, L - 0.1, lo);
  body.lineTo(0.1, lo);
  put(key, extrudeSide(body, W, 0.06));
  // glass house: windscreen and rear glass raked, narrower than the body
  const gh = new THREE.Shape(), ru = k.suv ? 1.45 : 1.8, rr = k.suv ? L - 0.55 : L - 1.0;
  gh.moveTo(1.4, belt - 0.02); gh.lineTo(ru, roof - 0.03); gh.quadraticCurveTo(ru + 0.2, roof, ru + 0.45, roof); gh.lineTo(rr - 0.3, roof); gh.quadraticCurveTo(rr, roof - 0.02, rr + 0.1, roof - 0.12);
  gh.lineTo(L - (k.suv ? 0.5 : 0.85), belt - 0.02); gh.lineTo(1.4, belt - 0.02);
  put("carGlass", extrudeSide(gh, W - 0.2, 0.03));
  const rf = new THREE.Shape();                                           // painted roof panel and pillars sit over the glass
  rf.moveTo(ru + 0.08, roof - 0.04); rf.quadraticCurveTo(ru + 0.2, roof + 0.03, ru + 0.45, roof + 0.03); rf.lineTo(rr - 0.3, roof + 0.03); rf.quadraticCurveTo(rr + 0.05, roof + 0.02, rr + 0.14, roof - 0.12);
  rf.lineTo(rr + 0.02, roof - 0.12); rf.quadraticCurveTo(rr - 0.05, roof - 0.02, rr - 0.3, roof - 0.04); rf.lineTo(ru + 0.45, roof - 0.04); rf.lineTo(ru + 0.08, roof - 0.04);
  put(key, extrudeSide(rf, W - 0.16, 0.025));
  for (const sx of [-1, 1]) {                                             // B pillar and door shut-lines in dark trim
    put("tyre", new THREE.BoxGeometry(0.06, roof - belt - 0.06, 0.07).translate(sx * (W / 2 - 0.1), (belt + roof) / 2, (ru + rr) / 2));
    put("tyre", new THREE.BoxGeometry(0.01, 0.55, 0.012).translate(sx * (W / 2 + 0.002), belt - 0.33, 1.55)); put("tyre", new THREE.BoxGeometry(0.01, 0.55, 0.012).translate(sx * (W / 2 + 0.002), belt - 0.33, (ru + rr) / 2 + 0.1)); put("tyre", new THREE.BoxGeometry(0.01, 0.5, 0.012).translate(sx * (W / 2 + 0.002), belt - 0.33, L - 1.15));
    put("tyre", new THREE.BoxGeometry(0.08, 0.1, 0.22).translate(sx * (W / 2 + 0.05), belt + 0.02, 1.52));      // door mirror
    put("tyre", new THREE.BoxGeometry(0.012, 0.03, 0.26).translate(sx * (W / 2 + 0.003), belt - 0.52, 2.6));       // sill trim
  }
  // bumpers, grille, lamps, plates
  put("tyre", new THREE.BoxGeometry(W - 0.2, 0.18, 0.06).translate(0, lo + 0.1, -0.01)); put("tyre", new THREE.BoxGeometry(W - 0.2, 0.16, 0.06).translate(0, lo + 0.1, L + 0.01));
  put("tyre", new THREE.BoxGeometry(0.9, 0.17, 0.04).translate(0, 0.55, -0.025));                                             // grille
  put("rim", new THREE.BoxGeometry(0.9, 0.012, 0.045).translate(0, 0.63, -0.026));
  for (const sx of [-1, 1]) {
    put("glow", new THREE.BoxGeometry(0.4, 0.1, 0.05).translate(sx * (W / 2 - 0.3), nose + 0.1, 0.0));                        // headlamps
    put("tail", new THREE.BoxGeometry(0.42, 0.11, 0.045).translate(sx * (W / 2 - 0.28), tail - 0.12, L + 0.005));              // tail lamps
  }
  put("paint", new THREE.BoxGeometry(0.5, 0.11, 0.015).translate(0, lo + 0.34, L + 0.015));                                    // number plates
  put("paint", new THREE.BoxGeometry(0.5, 0.11, 0.015).translate(0, lo + 0.14, -0.04));
  // wheels: dark arch, tyre, alloy with spokes and a hub
  for (const u of k.wheelbase) for (const sx of [-1, 1]) {
    const x = sx * (W / 2 - 0.09);
    put("tyre", new THREE.CylinderGeometry(r + 0.06, r + 0.06, 0.012, 20).rotateZ(Math.PI / 2).translate(sx * (W / 2 + 0.004), r, u));
    put("tyre", new THREE.CylinderGeometry(r, r, 0.22, 20).rotateZ(Math.PI / 2).translate(x, r, u));
    put("rim", new THREE.CylinderGeometry(r * 0.68, r * 0.68, 0.25, 16).rotateZ(Math.PI / 2).translate(x, r, u));
    for (let q = 0; q < 5; q++) put("tyre", new THREE.BoxGeometry(0.262, r * 0.1, r * 0.55).translate(0, 0, r * 0.34).rotateX(q / 5 * Math.PI * 2).translate(x, r, u));
    put("rim", new THREE.CylinderGeometry(r * 0.16, r * 0.16, 0.27, 10).rotateZ(Math.PI / 2).translate(x, r, u));
  }
  const m = new THREE.Matrix4().makeRotationY(flip ? Math.PI : 0);
  for (const [k2, g] of out) { g.translate(0, 0, -L / 2); g.applyMatrix4(m); g.translate(cx, 0, cz); add(k2, g); }
}
