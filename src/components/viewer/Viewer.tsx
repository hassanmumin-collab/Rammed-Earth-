import { useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Html, OrbitControls } from "@react-three/drei";
import * as THREE from "three";
import type { ModelData, Palette, ResolvedNote } from "../../lib/model-schema";
import { formatSolarTime, sunPosition } from "../../lib/sun";
import { liftHeight } from "../../lib/hallLayout";
import { createEarthMaterial, texturesFromData, type EarthTextures } from "./earthMaterial";
import { TEXTURE_SIZES, type EarthData } from "./earthData";
import { requestEarthData } from "./earthPreload";
import { buildFormwork, buildHall, buildWallSection } from "./hallGeometry";

export interface ViewerProps {
  model: ModelData;
  palette: Palette;
  /** Notes with their sources resolved on the server. Keys are "hotspot:id", "layer:id" and "stage:id". */
  notes: Record<string, ResolvedNote>;
  sunSource: { label: string; section: string };
}

/** Shared, mutable control of the build animation. Lives in a ref so the animation does not re-render React every frame. */
interface SeqCtl { active: boolean; t: number; playing: boolean; speed: number; cinematic: boolean; wallH: number; mode: "build" | "tour" }
interface Bridge { snapshot: () => string; invalidate: () => void; state: () => Record<string, unknown> }

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const smooth = (a: number, b: number, x: number) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };

declare global {
  interface Window {
    __viewer?: {
      snapshot: () => string; setView: (id: string) => void; setHour: (h: number) => void; state: () => Record<string, unknown>;
      setSeq: (t: number) => void; playSeq: () => void; pauseSeq: () => void; setSpeed: (n: number) => void; finishSeq: () => void;
      renderFrame: (t: number, mode?: "build" | "tour") => Promise<string>;
      playTour: () => void; setTour: (t: number) => void;
    };
  }
}

type SceneProps = ViewerProps & {
  hour: number; presetId: string; cutaway: boolean; activeId: string | null; seqOn: boolean; seq: React.MutableRefObject<SeqCtl>; bridge: React.MutableRefObject<Bridge | null>;
  onSelect: (id: string) => void; onReady: () => void;
};

function Scene(props: SceneProps) {
  const { model, palette, hour, presetId, cutaway, activeId, seqOn, seq, bridge, onSelect, onReady } = props;
  const d = model.dims;
  const { gl, scene, camera } = useThree();
  const invalidate = useThree((st) => st.invalidate);

  // Clipping lets the wall rise lift by lift in the build animation.
  const clip = useMemo(() => new THREE.Plane(new THREE.Vector3(0, -1, 0), 100), []);
  useEffect(() => { gl.localClippingEnabled = true; }, [gl]);

  // Every part of the model that the animation shows or hides is registered here by name.
  const reg = useRef<Record<string, any>>({});
  const setRef = (k: string) => (o: any) => { reg.current[k] = o; };

  // Geometry is built at once. The earth texture data is made in a Web Worker so the page stays responsive.
  type Built = { tex: EarthTextures; hall: ReturnType<typeof buildHall>; section: ReturnType<typeof buildWallSection>; formwork: THREE.BufferGeometry; mats: Record<string, any> };
  const [built, setBuilt] = useState<Built | null>(null);
  useEffect(() => {
    const hall = buildHall(d, palette);
    const section = buildWallSection(d, palette);
    const formwork = buildFormwork(d);
    const shade = palette.building_shades.meeting_hall?.multiply ?? "#ffffff";
    let current: EarthTextures | null = null;
    let mats: Record<string, any> | null = null;
    let timer = 0, dead = false;
    const apply = (data: EarthData) => {
      if (dead) return;
      const tex = texturesFromData(data);
      if (!mats) {
        const std = (hex: string, rough = 0.85, metal = 0, side: THREE.Side = THREE.FrontSide) => new THREE.MeshStandardMaterial({ color: hex, roughness: rough, metalness: metal, side });
        const glow = (hex: string, side: THREE.Side = THREE.FrontSide) => new THREE.MeshBasicMaterial({ color: hex, side });
        const earth = createEarthMaterial(tex, palette, shade, hall.eaveY, hall.baseY);
        earth.clippingPlanes = [clip];
        mats = {
          earth, section: createEarthMaterial(tex, palette, shade, hall.eaveY),
          plinth: std("#9a8366", 0.95), concrete: std("#8a867c", 0.95), timber: std("#7d5a38", 0.55), timberDark: std("#4a3020", 0.6), slat: std("#5e3f27", 0.5),
          roof: std("#6a5547", 0.6, 0.15, THREE.DoubleSide), fascia: std("#7d5a38", 0.55, 0, THREE.DoubleSide),
          plaster: std("#e4d1b0", 0.92), stone: std("#d9caa9", 0.5), tier: std("#cbb995", 0.7), stage: std("#8a6642", 0.45),
          brass: std("#c8a24a", 0.35, 0.85), leather: std("#8c4330", 0.55), ceilingBack: std("#3a281b", 1, 0, THREE.DoubleSide), ceilingSlat: std("#8f6a43", 0.5), ceilingRing: std("#a67c4d", 0.5, 0, THREE.DoubleSide),
          stepLight: glow("#ffd9a0"), oculus: glow("#ffe6bd", THREE.DoubleSide), cove: glow("#ffd29a"), bulb: glow("#ffe3b0"),
          platform: std("#cdbd9b", 0.6), trim: std("#a8977a", 0.7), rampStone: std("#cdbd9b", 0.65, 0, THREE.DoubleSide), carpet: std("#9b1c1c", 0.95, 0, THREE.DoubleSide), brassD: std("#c8a24a", 0.35, 0.85, THREE.DoubleSide),
          ground: std("#cdb894", 1), soil: std("#6d5036", 1),
          glass: new THREE.MeshStandardMaterial({ color: "#9fb8c0", roughness: 0.08, metalness: 0.0, transparent: true, opacity: 0.32, emissive: new THREE.Color("#ffcf8a"), emissiveIntensity: 0, depthWrite: false }),
        };
        current = tex;
        setBuilt({ tex, hall, section, formwork, mats });
      } else {
        for (const m of [mats.earth, mats.section]) { m.map = tex.map; m.normalMap = tex.normalMap; m.roughnessMap = tex.roughnessMap; m.needsUpdate = true; }
        current?.dispose();
        current = tex;
      }
      invalidate();
    };
    // The first set may already be finished: the start card asks for it while the visitor reads the card.
    void requestEarthData(palette, TEXTURE_SIZES.draft).then((data) => {
      apply(data);
      timer = window.setTimeout(() => { void requestEarthData(palette, TEXTURE_SIZES.full).then(apply); }, 300);
    });
    return () => { dead = true; window.clearTimeout(timer); current?.dispose(); };
  }, [d, palette, invalidate, clip]);

  const sun = useMemo(() => sunPosition(model.sun.latitude_deg, model.sun.day_of_year, hour), [model, hour]);
  const alt = sun.altitudeDeg;
  const day = smooth(-2, 12, alt);
  const night = 1 - smooth(-9, 3, alt);
  // Inside, the lights are never off: the hall is lit warmly by day too, and fully lit at night.
  const inLight = Math.max(night, 0.6);
  const bg = useMemo(() => {
    const dayC = new THREE.Color("#a9cde0"), duskC = new THREE.Color("#e7b98a"), nightC = new THREE.Color("#0f1624");
    const c = new THREE.Color();
    c.copy(nightC).lerp(duskC, smooth(-9, 0, alt)).lerp(dayC, smooth(0, 14, alt));
    return c;
  }, [alt]);

  const sunRef = useRef<THREE.DirectionalLight>(null);
  const occluders = ["earth", "plinth", "podium", "roof", "plasterSkin", "ceilingBack"].map((k) => ({ get current() { return reg.current[k] ?? null; } })) as unknown as React.RefObject<THREE.Object3D>[];

  // Instanced parts: matrices set once the meshes exist.
  useEffect(() => {
    if (!built) return;
    const put = (key: string, mats: THREE.Matrix4[]) => { const m = reg.current[key] as THREE.InstancedMesh | undefined; if (!m) return; mats.forEach((mx, i) => m.setMatrixAt(i, mx)); m.instanceMatrix.needsUpdate = true; };
    put("seatLeather", built.hall.seatMatrices); put("seatTimber", built.hall.seatMatrices);
    put("rafters", built.hall.rafterMatrices); put("slats", built.hall.slatMatrices); put("ceilingSlats", built.hall.ceilingSlatMatrices);
    invalidate();
  }, [built, invalidate]);

  useEffect(() => { if (built) { built.mats.glass.emissiveIntensity = night * 0.9; invalidate(); } }, [night, built, invalidate]);

  // Sun light follows the computed direction. Shadows are real: they come from the sun's altitude and azimuth.
  useEffect(() => {
    const l = sunRef.current;
    if (!l) return;
    l.position.set(sun.direction[0] * 80, Math.max(2, sun.direction[1] * 80), sun.direction[2] * 80);
    l.target.position.set(0, 0, 0);
    l.target.updateMatrixWorld();
    invalidate();
  }, [sun, invalidate]);

  // Camera presets, animated.
  const preset = model.presets.find((p) => p.id === presetId) ?? model.presets[0]!;
  const target = useRef(new THREE.Vector3(...preset.target));
  const controls = useRef<any>(null);
  const goal = useRef({ pos: new THREE.Vector3(...preset.position), tgt: new THREE.Vector3(...preset.target), moving: true });
  const cutawayView = useMemo(() => ({ pos: new THREE.Vector3(2.6, 3.0, 9.6), tgt: new THREE.Vector3(0.1, 2.4, 0) }), []);
  useEffect(() => {
    const v = cutaway ? cutawayView : { pos: new THREE.Vector3(...preset.position), tgt: new THREE.Vector3(...preset.target) };
    goal.current = { pos: v.pos.clone(), tgt: v.tgt.clone(), moving: true };
    invalidate();
  }, [preset, cutaway, cutawayView, invalidate]);

  // Build animation: what is visible at time tt (0 to 1). When the animation is not active, everything is shown.
  const stg = useMemo(() => Object.fromEntries(model.build_sequence.stages.map((s) => [s.id, s])), [model]);
  // Camera path of the tour of the finished hall: a smooth curve through the key points of each shot.
  const tour = useMemo(() => {
    let start = 0;
    return model.tour.shots.map((sh) => {
      const o = {
        sh, start,
        pos: new THREE.CatmullRomCurve3(sh.keyframes.map((k) => new THREE.Vector3(...k.pos)), false, "centripetal"),
        tgt: new THREE.CatmullRomCurve3(sh.keyframes.map((k) => new THREE.Vector3(...k.target)), false, "centripetal"),
      };
      start += sh.seconds;
      return o;
    });
  }, [model]);
  const applySeq = (tt: number, active: boolean) => {
    const g = reg.current;
    const show = (on: boolean, ...keys: string[]) => keys.forEach((k) => { const o = g[k]; if (o && o.visible !== on) o.visible = on; });
    const done = !active || tt >= 1;
    const fnd = stg.foundation!, forms = stg.forms!, lifts = stg.lifts!, opens = stg.openings!, bond = stg["bond-beam"]!, frame = stg["roof-frame"]!, cover = stg["roof-cover"]!, appr = stg.approach!, inter = stg.interior!;
    const H = d.wall_height_m, plin = d.plinth_height_m;
    const p = done ? 1 : clamp01((tt - lifts.from) / (lifts.to - lifts.from));
    const wallH = done ? H : tt < lifts.from ? plin : liftHeight(d, palette.lift_height_m, p);
    const Y0 = d.platform_height_m;                                     // the wall stands on the raised ring
    clip.constant = wallH >= H ? 100 : wallH + Y0;
    seq.current.wallH = wallH;
    show(done || tt >= fnd.from + 0.005, "plinth", "footing", "podium", "platformTrim", "platformInlay");
    show(done || tt >= lifts.from, "earth");
    const fw = g.formwork;
    if (fw) {
      const on = !done && tt >= forms.from && tt < lifts.to;
      fw.visible = on;
      if (on) {
        const lifted = Math.ceil((H - plin) / palette.lift_height_m);
        fw.position.y = Math.max(plin, wallH - 0.6) + Y0;
        fw.rotation.y = tt < lifts.from ? 0 : -(((p * lifted) % 1) * Math.PI * 2);
      }
    }
    show(done || tt >= opens.from, "glass", "frames");
    show(done || tt >= bond.from, "bondBeam");
    show(done || tt >= appr.from, "stairsOut", "ramp", "rails", "toiletWalls", "toiletRoof", "toiletDoors", "toiletSigns");
    show(done || tt >= appr.from + 0.5 * (appr.to - appr.from), "carpet");
    const rafters = g.rafters as THREE.InstancedMesh | undefined;
    if (rafters) {
      const n = done ? d.rafter_count : Math.floor(d.rafter_count * clamp01((tt - frame.from) / (frame.to - frame.from)));
      rafters.count = n; rafters.visible = n > 0;
    }
    show(done || tt >= frame.from + 0.01, "compression");
    const coverP = done ? 1 : clamp01((tt - cover.from) / (cover.to - cover.from));
    const roofHidden = !done && tt >= inter.from && (seq.current.cinematic ? true : tt < inter.to - 0.04);   // lift the roof away while the interior is fitted
    show(!roofHidden && (done || tt >= cover.from), "roof", "fascia");
    if (built) { const rm = built.mats.roof as THREE.MeshStandardMaterial; const tr = coverP < 1; if (rm.transparent !== tr) { rm.transparent = tr; rm.needsUpdate = true; } rm.opacity = tr ? 0.25 + 0.75 * coverP : 1; }
    // Interior
    const u = done ? 1 : clamp01((tt - inter.from) / (inter.to - inter.from));
    show(done || u > 0, "floor", "inlay", "stage", "stageWall");
    show(done || u >= 0.12, "stageSteps", "stageRamp");
    const rowsN = d.seat_rows;
    for (let k = 0; k < rowsN; k++) show(done || u >= 0.05 + k * 0.1, `tier${k}`);
    show(done || u >= 0.55, "stepLights");
    const rowsShown = done ? rowsN : Math.max(0, Math.min(rowsN, Math.floor((u - 0.08) / 0.1) + 1));
    for (const key of ["seatLeather", "seatTimber"]) {
      const m = g[key] as THREE.InstancedMesh | undefined;
      if (m && built) { const c = rowsShown > 0 ? built.hall.seatRowCounts[rowsShown - 1]! : 0; m.count = c; m.visible = c > 0; }
    }
    show(done || u >= 0.65, "plasterSkin", "slats");
    show(done || u >= 0.78, "ceilingBack", "ceilingSlats", "ceilingRings");
    show(done || u >= 0.9, "brassRing", "oculus", "cove", "stems", "bulbs");
    if (built) {
      const gm = built.mats.ground as THREE.MeshStandardMaterial;
      const clear = !done && tt < lifts.from + 0.02;                        // see the footing through the ground while it is poured
      if (gm.transparent !== clear) { gm.transparent = clear; gm.needsUpdate = true; }
      gm.opacity = clear ? 0.28 : 1;
    }
  };

  const wasSeq = useRef(false);   // restore the preset camera only when an animation or tour ends, never on first load
  useEffect(() => {
    if (seqOn) { wasSeq.current = true; return; }
    if (!wasSeq.current) return;
    wasSeq.current = false;
    goal.current = { pos: new THREE.Vector3(...preset.position), tgt: new THREE.Vector3(...preset.target), moving: true };
    invalidate();
  }, [seqOn]); // eslint-disable-line react-hooks/exhaustive-deps

  const first = useRef(true);
  // Overlay markers mount after the first frame. Mounting them in the same commit as the canvas can lose the first one.
  const [markersOn, setMarkersOn] = useState(false);
  useFrame((st, dt) => {
    const sq = seq.current;
    if (sq.playing) {
      sq.t = Math.min(1, sq.t + (dt * sq.speed) / (sq.mode === "tour" ? model.tour.duration_s : model.build_sequence.duration_s));
      if (sq.t >= 1) sq.playing = false;
      st.invalidate();
    }
    applySeq(sq.mode === "tour" ? 1 : sq.active ? sq.t : 1, sq.mode === "tour" ? false : sq.active);
    const g = goal.current;
    if (sq.cinematic && sq.mode === "tour") {
      const sec = sq.t * model.tour.duration_s;
      const cur = [...tour].reverse().find((x) => sec >= x.start) ?? tour[0]!;
      const u = clamp01((sec - cur.start) / cur.sh.seconds), uu = cur.sh.ease === "linear" ? u : smooth(0, 1, u);
      cur.pos.getPoint(uu, camera.position);
      cur.tgt.getPoint(uu, target.current);
      if (controls.current) { controls.current.target.copy(target.current); controls.current.update(); } else camera.lookAt(target.current);
      g.moving = false; st.invalidate();
    } else if (sq.cinematic) {
      // A slow orbit round the building while the build animation plays (used for the video). Over the last stage the camera
      // flies down over the wall and into the hall, and ends looking at the stage under the slat ceiling.
      const tc = Math.min(sq.t, 0.88), a = -2.6 + 1.9 * tc, r = 42 - 6 * tc, h = 24 - 8 * tc;
      const u = smooth(0.88, 1.0, sq.t);
      const inside = model.presets.find((p) => p.id === "interior") ?? model.presets[0]!;
      camera.position.set(r * Math.cos(a), h, r * Math.sin(a)).lerp(new THREE.Vector3(...inside.position), u);
      target.current.set(0, 2.5, 0).lerp(new THREE.Vector3(...inside.target), u);
      if (controls.current) { controls.current.target.copy(target.current); controls.current.update(); } else camera.lookAt(target.current);
      g.moving = false; st.invalidate();
    } else if (g.moving) {
      st.invalidate(); // keep animating the camera, then go idle
      const k = 1 - Math.pow(0.0015, dt);
      camera.position.lerp(g.pos, k);
      target.current.lerp(g.tgt, k);
      if (camera.position.distanceTo(g.pos) < 0.02 && target.current.distanceTo(g.tgt) < 0.02) g.moving = false;
      if (controls.current) { controls.current.target.copy(target.current); controls.current.update(); }
      else camera.lookAt(target.current);
    }
    if (controls.current) controls.current.enabled = !sq.cinematic;
    if (first.current && built) {
      if (controls.current) { camera.position.copy(g.pos); controls.current.target.copy(g.tgt); controls.current.update(); target.current.copy(g.tgt); }
      first.current = false; onReady(); setMarkersOn(true);
    }
  });

  // Hooks for tests and the toolbar.
  useEffect(() => {
    bridge.current = {
      snapshot: () => { gl.render(scene, camera); return gl.domElement.toDataURL("image/png"); },
      invalidate,
      state: () => ({
        camera: camera.position.toArray(), altitude: alt, azimuth: sun.azimuthDeg, night, cutaway,
        seq: { active: seq.current.active, t: seq.current.t, playing: seq.current.playing, wallH: seq.current.wallH },
        // which parts of the model are shown right now, and how many seats
        parts: Object.fromEntries(Object.entries(reg.current).filter(([, o]) => o).map(([k, o]) => [k, !!o.visible])),
        seats: (reg.current.seatLeather as THREE.InstancedMesh | undefined)?.count ?? 0,
        wallClip: clip.constant,
      }),
    };
    return () => { bridge.current = null; };
  });

  const sunI = 3.4 * smooth(0, 25, alt);
  const warm = new THREE.Color("#ffd9a8").lerp(new THREE.Color("#fff4e0"), smooth(5, 35, alt));
  const maxPolar = preset.inside ? Math.PI - 0.02 : Math.PI / 2 - 0.01;
  const markerStyle = (active: boolean, shown = true): React.CSSProperties => ({ display: shown ? "block" : "none", width: 28, height: 28, borderRadius: 14, border: "2px solid #2b2623", background: active ? "#a8472a" : "#f3e9d8", color: active ? "#fff" : "#2b2623", fontWeight: 700, fontSize: 13, cursor: "pointer", boxShadow: "0 1px 4px rgba(0,0,0,.4)" });
  const showHall = !cutaway;
  const glowTint = (hex: string) => new THREE.Color(hex).multiplyScalar(0.55 + 0.45 * inLight);

  return (
    <>
      <color attach="background" args={[bg]} />
      <fog attach="fog" args={[bg, 140, 320]} />
      <hemisphereLight args={["#cfe0ea", "#b39a72", 0.35 + 1.05 * day + 0.06 * night]} />
      <ambientLight intensity={0.15 + 0.35 * day} />
      <directionalLight ref={sunRef} color={warm} intensity={sunI} castShadow shadow-mapSize={[2048, 2048]} shadow-bias={-0.0004} shadow-normalBias={0.06}
        shadow-camera-left={-32} shadow-camera-right={32} shadow-camera-top={32} shadow-camera-bottom={-32} shadow-camera-near={1} shadow-camera-far={220} />
      <directionalLight position={[-20, 25, 10]} color="#8aa0c8" intensity={0.5 * night} />
      {built?.hall.lightPositions.map((p, i) => <pointLight key={i} position={p} color="#ffcf8a" intensity={70 * inLight} distance={20} decay={2} />)}

      {built && (() => { const b = built, h = b.hall, M = b.mats; if (M.stepLight.color) { M.stepLight.color.copy(glowTint("#ffd9a0")); M.cove.color.copy(glowTint("#ffd29a")); M.bulb.color.copy(glowTint("#ffe3b0")); M.oculus.color.copy(glowTint("#ffe6bd")); } return (
      <>
      <mesh rotation-x={-Math.PI / 2} position={[0, -0.001, 0]} receiveShadow visible={showHall} material={M.ground}><planeGeometry args={[500, 500]} /></mesh>

      <group visible={showHall}>
        <mesh ref={setRef("footing")} geometry={h.footing} material={M.concrete} receiveShadow />
        <mesh ref={setRef("plinth")} geometry={h.plinth} material={M.plinth} castShadow receiveShadow />
        <mesh ref={setRef("earth")} geometry={h.earth} material={M.earth} castShadow receiveShadow />
        <mesh ref={setRef("bondBeam")} geometry={h.bondBeam} material={M.timber} castShadow receiveShadow />
        <mesh ref={setRef("glass")} geometry={h.glass} material={M.glass} renderOrder={2} />
        <mesh ref={setRef("frames")} geometry={h.frames} material={M.timber} castShadow receiveShadow />
        <mesh ref={setRef("formwork")} geometry={b.formwork} material={M.timberDark} castShadow visible={false} />

        <instancedMesh frustumCulled={false} ref={setRef("rafters")} args={[h.rafterGeo, M.timber, d.rafter_count]} castShadow />
        <mesh ref={setRef("compression")} geometry={h.compressionRing} material={M.timber} castShadow />
        <mesh ref={setRef("roof")} geometry={h.roofCone} material={M.roof} castShadow receiveShadow />
        <mesh ref={setRef("fascia")} geometry={h.fascia} material={M.fascia} castShadow />

        <mesh ref={setRef("floor")} geometry={h.floor} material={M.stone} receiveShadow />
        <mesh ref={setRef("inlay")} geometry={h.inlay} material={M.brass} />
        <mesh ref={setRef("stage")} geometry={h.stage} material={M.stage} castShadow receiveShadow />
        {h.tierRows.map((g, k) => <mesh key={k} ref={setRef(`tier${k}`)} geometry={g} material={M.tier} castShadow receiveShadow />)}
        <mesh ref={setRef("podium")} geometry={h.podium} material={M.platform} castShadow receiveShadow />
        <mesh ref={setRef("platformTrim")} geometry={h.platformTrim} material={M.trim} castShadow receiveShadow />
        <mesh ref={setRef("platformInlay")} geometry={h.platformInlay} material={M.brass} />
        <mesh ref={setRef("stairsOut")} geometry={h.stairsOut} material={M.platform} castShadow receiveShadow />
        <mesh ref={setRef("ramp")} geometry={h.ramp} material={M.rampStone} castShadow receiveShadow />
        <mesh ref={setRef("rails")} geometry={h.rails} material={M.brassD} castShadow />
        <mesh ref={setRef("carpet")} geometry={h.carpet} material={M.carpet} receiveShadow />
        <mesh ref={setRef("stageSteps")} geometry={h.stageSteps} material={M.stage} castShadow receiveShadow />
        <mesh ref={setRef("stageRamp")} geometry={h.stageRamp} material={M.stage} castShadow receiveShadow />
        <mesh ref={setRef("toiletWalls")} geometry={h.toiletWalls} material={M.stone} castShadow receiveShadow />
        <mesh ref={setRef("toiletRoof")} geometry={h.toiletRoof} material={M.trim} castShadow receiveShadow />
        <mesh ref={setRef("toiletDoors")} geometry={h.toiletDoors} material={M.stage} castShadow />
        <mesh ref={setRef("toiletSigns")} geometry={h.toiletSigns} material={M.brass} />
        <mesh ref={setRef("stageWall")} geometry={h.stageWall} material={M.earth} castShadow receiveShadow />
        <mesh ref={setRef("stepLights")} geometry={h.stepLights} material={M.stepLight} />
        <instancedMesh frustumCulled={false} ref={setRef("seatLeather")} args={[h.seatLeather, M.leather, h.seatCount]} castShadow receiveShadow />
        <instancedMesh frustumCulled={false} ref={setRef("seatTimber")} args={[h.seatTimber, M.timberDark, h.seatCount]} castShadow />

        <mesh ref={setRef("plasterSkin")} geometry={h.plasterSkin} material={M.plaster} receiveShadow />
        <instancedMesh frustumCulled={false} ref={setRef("slats")} args={[h.slatGeo, M.slat, h.slatMatrices.length]} receiveShadow />

        <mesh ref={setRef("ceilingBack")} geometry={h.ceilingBacking} material={M.ceilingBack} castShadow />
        <instancedMesh frustumCulled={false} ref={setRef("ceilingSlats")} args={[h.ceilingSlatGeo, M.ceilingSlat, h.ceilingSlatMatrices.length]} />
        <mesh ref={setRef("ceilingRings")} geometry={h.ceilingRings} material={M.ceilingRing} />
        <mesh ref={setRef("brassRing")} geometry={h.brassRing} material={M.brass} />
        <mesh ref={setRef("oculus")} geometry={h.oculusGlow} material={M.oculus} />
        <mesh ref={setRef("cove")} geometry={h.coveLight} material={M.cove} />
        <mesh ref={setRef("stems")} geometry={h.pendantStems} material={M.brass} />
        <mesh ref={setRef("bulbs")} geometry={h.pendantBulbs} material={M.bulb} />

        {markersOn && model.hotspots.map((hs, i) => (
          <Html key={hs.id} position={hs.position} center zIndexRange={[20, 0]} occlude={occluders}>
            <button type="button" data-testid="hotspot-marker" data-hotspot={hs.id} aria-label={`Hotspot ${i + 1}: ${hs.title}`} style={markerStyle(activeId === hs.id, !cutaway && !seqOn)} onClick={() => onSelect(hs.id)}>{i + 1}</button>
          </Html>
        ))}
      </group>

      <group visible={cutaway}>
        <mesh geometry={b.section.soil} material={M.soil} receiveShadow />
        <mesh geometry={b.section.footing} material={M.concrete} castShadow receiveShadow />
        <mesh geometry={b.section.stem} material={M.plinth} castShadow receiveShadow />
        <mesh geometry={b.section.earth} material={M.section} castShadow receiveShadow />
        <mesh geometry={b.section.timber} material={M.timber} castShadow receiveShadow />
        {markersOn && model.cutaway.layers.map((l, i) => (
          <Html key={l.id} position={b.section.labelPositions[l.id] ?? [0, 0, 0.62]} center zIndexRange={[20, 0]}>
            <button type="button" data-testid="layer-marker" data-layer={l.id} aria-label={`Layer ${i + 1}: ${l.title}`} style={markerStyle(activeId === l.id, cutaway)} onClick={() => onSelect(l.id)}>{i + 1}</button>
          </Html>
        ))}
      </group>
      </>
      ); })()}

      <OrbitControls ref={controls} makeDefault enableDamping dampingFactor={0.08} minDistance={cutaway ? 2 : 0.5} maxDistance={cutaway ? 25 : 130} maxPolarAngle={maxPolar}
        onStart={() => { goal.current.moving = false; }} />
    </>
  );
}

export default function Viewer(props: ViewerProps) {
  const { model, notes, sunSource } = props;
  const wrapRef = useRef<HTMLDivElement>(null);
  const [hour, setHour] = useState(model.presets[0]!.hour);
  const [presetId, setPresetId] = useState(model.presets[0]!.id);
  const [cutaway, setCutaway] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [webgl, setWebgl] = useState(true);
  const [fs, setFs] = useState(false);

  // Build animation state. The live values sit in `seq`; `ui` is a slow copy for the buttons and text.
  const seq = useRef<SeqCtl>({ active: false, t: 1, playing: false, speed: 1, cinematic: false, wallH: 0, mode: "build" });
  const bridge = useRef<Bridge | null>(null);
  const [ui, setUi] = useState<{ active: boolean; t: number; playing: boolean; mode: "build" | "tour" }>({ active: false, t: 1, playing: false, mode: "build" });
  const hourRef = useRef(hour);
  hourRef.current = hour;
  const [speed, setSpeedState] = useState(1);
  const [recording, setRecording] = useState(false);
  const [recStatus, setRecStatus] = useState("");

  const poke = () => bridge.current?.invalidate();
  const sync = () => setUi((u) => { const s = seq.current; return u.active === s.active && Math.abs(u.t - s.t) < 0.002 && u.playing === s.playing && u.mode === s.mode ? u : { active: s.active, t: s.t, playing: s.playing, mode: s.mode }; });
  useEffect(() => { const id = window.setInterval(sync, 120); return () => window.clearInterval(id); }, []);

  const choosePreset = (id: string) => { const p = model.presets.find((x) => x.id === id); if (!p) return; setCutaway(false); setPresetId(id); setHour(p.hour); };
  const setSeq = (t: number) => { const s = seq.current; s.active = true; s.t = clamp01(t); s.playing = false; if (s.mode === "tour") s.cinematic = true; sync(); poke(); };
  const setTour = (t: number) => { const s = seq.current; s.mode = "tour"; s.cinematic = true; setCutaway(false); setSeq(t); };
  const playSeq = () => { const s = seq.current; if (s.mode !== "build") { s.mode = "build"; s.cinematic = false; s.t = 0; } if (!s.active || s.t >= 1) { s.t = 0; } s.active = true; s.playing = true; setCutaway(false); sync(); poke(); };
  const playTour = () => { const s = seq.current; if (s.mode !== "tour" || !s.active || s.t >= 1) s.t = 0; s.mode = "tour"; s.cinematic = true; s.active = true; s.playing = true; setCutaway(false); sync(); poke(); };
  const pauseSeq = () => { seq.current.playing = false; sync(); poke(); };
  const finishSeq = () => { const s = seq.current; s.active = false; s.playing = false; s.t = 1; s.cinematic = false; s.mode = "build"; sync(); poke(); };
  const setSpeed = (n: number) => { seq.current.speed = n; setSpeedState(n); };

  useEffect(() => {
    window.__viewer = {
      snapshot: () => bridge.current?.snapshot() ?? "",
      setView: choosePreset, setHour,
      state: () => bridge.current?.state() ?? {},
      setSeq, playSeq, pauseSeq, setSpeed, finishSeq, playTour, setTour,
      // Used to render the build video frame by frame: shows the hall at time t with the slow orbit camera and returns a PNG.
      renderFrame: async (t: number, mode: "build" | "tour" = "build") => {
        const s = seq.current;
        s.mode = mode; s.cinematic = true; s.active = true; s.playing = false; s.t = clamp01(t);
        const raf2 = () => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));
        const wantHour = mode === "tour" ? ([...model.tour.shots].reduce<{ at: number; h: number }[]>((acc, sh) => [...acc, { at: (acc.length ? acc[acc.length - 1]!.at : 0) + (acc.length ? model.tour.shots[acc.length - 1]!.seconds : 0), h: sh.hour }], []).reverse().find((x) => t * model.tour.duration_s >= x.at)?.h ?? model.tour.shots[0]!.hour) : model.presets[0]!.hour;
        if (wantHour !== hourRef.current) { setHour(wantHour); await raf2(); }
        poke();
        await raf2();
        return bridge.current?.snapshot() ?? "";
      },
    };
    return () => { delete window.__viewer; };
  });

  useEffect(() => {
    const c = document.createElement("canvas");
    if (!(c.getContext("webgl2") || c.getContext("webgl"))) setWebgl(false);
    const onFs = () => setFs(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", onFs);
    return () => document.removeEventListener("fullscreenchange", onFs);
  }, []);

  const shots = model.tour.shots;
  const shotAt = (t: number) => { let at = 0; for (const sh of shots) { if (t * model.tour.duration_s < at + sh.seconds) return sh; at += sh.seconds; } return shots[shots.length - 1]!; };
  const curShot = shotAt(ui.t);
  useEffect(() => { if (ui.active && ui.mode === "tour" && curShot.hour !== hour) setHour(curShot.hour); }, [ui.active, ui.mode, curShot.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const sun = useMemo(() => sunPosition(model.sun.latitude_deg, model.sun.day_of_year, hour), [model, hour]);
  const noteKey = (id: string) => `${cutaway ? "layer" : "hotspot"}:${id}`;
  const active = activeId ? notes[noteKey(activeId)] : null;
  const stages = model.build_sequence.stages;
  const stage = stages.find((s) => ui.t >= s.from && ui.t < s.to) ?? stages[stages.length - 1]!;
  const stageNote = notes[`stage:${stage.id}`];

  const shot = () => {
    const url = window.__viewer?.snapshot();
    if (!url) return;
    const a = document.createElement("a");
    a.href = url; a.download = `earthworks-${model.id}-${presetId}-${formatSolarTime(hour).replace(":", "")}.png`;
    document.body.appendChild(a); a.click(); a.remove();
  };
  const toggleFs = () => { const el = wrapRef.current; if (!el) return; if (document.fullscreenElement) void document.exitFullscreen(); else void el.requestFullscreen?.(); };

  // Record the build animation as a WebM video: the canvas is recorded while the animation plays with a slow orbit.
  const record = async () => {
    const canvas = wrapRef.current?.querySelector("canvas");
    if (!canvas || typeof MediaRecorder === "undefined" || !("captureStream" in canvas)) { setRecStatus("This browser cannot record video."); return; }
    const mime = ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"].find((m) => MediaRecorder.isTypeSupported(m));
    const rec = new MediaRecorder(canvas.captureStream(30), mime ? { mimeType: mime, videoBitsPerSecond: 4_000_000 } : undefined);
    const chunks: Blob[] = [];
    rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    const stopped = new Promise<void>((res) => { rec.onstop = () => res(); });
    const s = seq.current;
    setRecording(true); setRecStatus("Recording. The animation plays once.");
    setCutaway(false); s.cinematic = true; s.active = true; s.t = 0; s.playing = true; sync(); poke();
    rec.start(250);
    await new Promise<void>((res) => { const id = window.setInterval(() => { if (s.t >= 1 && !s.playing) { window.clearInterval(id); res(); } }, 100); });
    await new Promise((r) => window.setTimeout(r, 1500));
    rec.stop(); await stopped;
    s.cinematic = false; sync(); poke();
    const blob = new Blob(chunks, { type: mime ?? "video/webm" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = `earthworks-${model.id}-build-animation.webm`;
    document.body.appendChild(a); a.click(); a.remove();
    window.setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
    setRecording(false); setRecStatus(`Saved a video of ${(blob.size / 1024 / 1024).toFixed(1)} MB.`);
  };

  const btn = "min-h-11 rounded border-2 border-charcoal px-3 py-2 text-sm font-semibold hover:bg-sand-dark focus-visible:outline-2 disabled:opacity-50";
  const on = "bg-terracotta text-white border-terracotta hover:bg-terracotta";

  if (!webgl) return <p className="rounded border-2 border-terracotta bg-white p-4" data-testid="no-webgl">This 3D view needs WebGL, which this browser does not offer.</p>;

  const NoteBody = ({ n }: { n: ResolvedNote }) => (
    <>
      <p className="mt-1 text-sm" data-testid="note-text">{n.note}</p>
      {n.check && <p className="mt-1 text-sm font-semibold text-terracotta" data-testid="note-check">To check: {n.check}</p>}
      {n.kind === "design"
        ? <p className="mt-2 text-xs font-semibold" data-testid="note-design">Design choice in this illustration. It makes no technical claim, so it has no source.</p>
        : (<><p className="mt-2 text-xs font-semibold">Sources</p><ul className="list-disc pl-5 text-xs" data-testid="note-sources">{n.citations.map((c) => <li key={c.label + c.section}>{c.label}, section {c.section}</li>)}</ul></>)}
    </>
  );

  return (
    <div ref={wrapRef} data-testid="viewer" data-ready={ready ? "true" : "false"} data-preset={presetId} data-cutaway={cutaway ? "true" : "false"} data-hour={hour}
      data-sun-altitude={sun.altitudeDeg.toFixed(2)} data-sun-azimuth={sun.azimuthDeg.toFixed(2)} data-seq-active={ui.active ? "true" : "false"} data-seq-mode={ui.active ? ui.mode : ""} data-seq-stage={ui.active ? (ui.mode === "tour" ? `tour:${curShot.id}` : stage.id) : ""} className="bg-sand">
      <div className="relative w-full overflow-hidden rounded border-2 border-charcoal" style={{ aspectRatio: fs ? undefined : "16 / 9", height: fs ? "70vh" : undefined, touchAction: "none" }}>
        <Canvas shadows="percentage" frameloop="demand" dpr={[1, 1.75]} camera={{ fov: 50, near: 0.1, far: 500, position: [-40, 30, 40] }} gl={{ antialias: true, toneMappingExposure: 1.35 }}>
          <Scene {...props} hour={hour} presetId={presetId} cutaway={cutaway} activeId={activeId} seqOn={ui.active} seq={seq} bridge={bridge} onSelect={setActiveId} onReady={() => setReady(true)} />
        </Canvas>
        {!ready && <p className="absolute inset-0 flex items-center justify-center bg-sand/90 font-semibold" data-testid="viewer-loading">Loading the 3D model</p>}
        <p className="pointer-events-none absolute left-2 top-2 rounded bg-white/85 px-2 py-1 text-xs font-semibold">Concept visual. Not a construction design.</p>
        {ui.active && <p className="pointer-events-none absolute bottom-2 left-2 rounded bg-white/90 px-2 py-1 text-sm font-semibold" data-testid="seq-caption">{ui.mode === "tour" ? curShot.title : stage.title}</p>}
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2" role="group" aria-label="Camera views">
        {model.presets.map((p) => (
          <button key={p.id} type="button" data-testid={`preset-${p.id}`} aria-pressed={presetId === p.id && !cutaway} className={`${btn} ${presetId === p.id && !cutaway ? on : ""}`} onClick={() => choosePreset(p.id)}>{p.label}</button>
        ))}
        {model.presets_unavailable.map((p) => (
          <button key={p.id} type="button" disabled title={p.reason} data-testid={`preset-${p.id}`} className={btn}>{p.label}</button>
        ))}
      </div>
      {model.presets_unavailable.map((p) => <p key={p.id} className="mt-1 text-xs">{p.label} view: {p.reason}</p>)}

      <div className="mt-3 rounded border-2 border-charcoal p-3">
        <label htmlFor="sun" className="block text-sm font-semibold">Sun: <span data-testid="sun-time">{formatSolarTime(hour)}</span> local solar time, {model.sun.day_label}</label>
        <input id="sun" data-testid="sun-slider" type="range" min={5} max={20} step={0.25} value={hour} onChange={(e) => setHour(parseFloat(e.target.value))} className="mt-1 w-full" aria-valuetext={`${formatSolarTime(hour)} local solar time`} />
        <p className="text-xs" data-testid="sun-readout">Sun height {sun.altitudeDeg.toFixed(0)} degrees above the horizon, {sun.altitudeDeg > 0 ? "direction" : "below the horizon, was"} {sun.azimuthDeg.toFixed(0)} degrees from north.</p>
        <p className="mt-1 text-xs">Shadows follow the sun for Mogadishu at {model.sun.latitude_deg.toFixed(2)} degrees north. Position source: {sunSource.label}, {sunSource.section}. Times are solar time, not clock time ({model.sun.timezone}).</p>
      </div>

      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" data-testid="cutaway-toggle" aria-pressed={cutaway} className={`${btn} ${cutaway ? on : ""}`} onClick={() => { setCutaway((c) => !c); setActiveId(null); }}>{cutaway ? "Close the wall section" : "Show a wall section"}</button>
        <button type="button" data-testid="fullscreen" className={btn} onClick={toggleFs}>{fs ? "Exit full screen" : "Full screen"}</button>
        <button type="button" data-testid="screenshot" className={btn} onClick={shot}>Save a PNG</button>
      </div>

      <section className="mt-4 rounded border-2 border-charcoal p-3" aria-label={model.build_sequence.title} data-testid="seq-panel">
        <h2 className="text-lg font-semibold">{model.build_sequence.title}</h2>
        <p className="text-xs">An animation of the hall going up, stage by stage, and a tour of the finished hall. Each stage has a short note with its sources.</p>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          {ui.playing
            ? <button type="button" data-testid="seq-pause" className={`${btn} ${on}`} onClick={pauseSeq}>Pause</button>
            : <button type="button" data-testid="seq-play" className={btn} onClick={playSeq}>{ui.active && ui.mode === "build" && ui.t < 1 ? "Continue" : "Play the build animation"}</button>}
          {!ui.playing && <button type="button" data-testid="tour-play" className={btn} onClick={playTour}>{ui.active && ui.mode === "tour" && ui.t < 1 ? "Continue the tour" : "Take a tour of the finished hall"}</button>}
          <button type="button" data-testid="seq-finish" className={btn} onClick={finishSeq} disabled={!ui.active}>Show the finished hall</button>
          <label className="text-sm font-semibold" htmlFor="seq-speed">Speed</label>
          <select id="seq-speed" data-testid="seq-speed" className="min-h-11 rounded border-2 border-charcoal bg-white px-2" value={speed} onChange={(e) => setSpeed(Number(e.target.value))}>
            {[1, 2, 4].map((n) => <option key={n} value={n}>{n}x</option>)}
          </select>
          <button type="button" data-testid="seq-record" className={btn} onClick={() => void record()} disabled={recording}>{recording ? "Recording..." : "Save the animation as a video"}</button>
        </div>
        <input type="range" data-testid="seq-slider" aria-label="Build progress" className="mt-2 w-full" min={0} max={1000} value={Math.round(ui.t * 1000)} onChange={(e) => setSeq(Number(e.target.value) / 1000)} />
        <p className="text-xs" data-testid="seq-status" aria-live="polite">{recStatus}</p>
        {ui.active && ui.mode === "tour" && notes[`tour:${curShot.id}`] ? (
          <div className="mt-2 rounded bg-white/70 p-3" data-testid="tour-note" data-shot={curShot.id}>
            <h3 className="text-base font-semibold" data-testid="tour-shot-title">{curShot.title}</h3>
            <NoteBody n={notes[`tour:${curShot.id}`]!} />
          </div>
        ) : ui.active && stageNote ? (
          <div className="mt-2 rounded bg-white/70 p-3" data-testid="seq-note" data-stage={stage.id}>
            <h3 className="text-base font-semibold" data-testid="seq-stage-title">{stage.title}</h3>
            <NoteBody n={stageNote} />
          </div>
        ) : <p className="mt-2 text-sm" data-testid="seq-hint">Press play, or drag the slider, to watch the hall being built, or take the tour of the finished hall.</p>}
      </section>

      <div className="mt-4 grid gap-4 md:grid-cols-2">
        <section aria-label={cutaway ? model.cutaway.title : "Hotspots"}>
          <h2 className="mb-2 text-lg font-semibold">{cutaway ? model.cutaway.title : "Hotspots"}</h2>
          <ol className="space-y-1" data-testid="note-list">
            {(cutaway ? model.cutaway.layers : model.hotspots).map((h, i) => (
              <li key={h.id}><button type="button" data-testid="note-button" data-note={h.id} className={`w-full rounded border border-charcoal px-3 py-2 text-left text-sm hover:bg-sand-dark ${activeId === h.id ? "bg-white font-semibold" : ""}`} onClick={() => setActiveId(h.id)}><span className="mr-2 font-bold text-terracotta">{i + 1}</span>{h.title}</button></li>
            ))}
          </ol>
        </section>
        <section aria-live="polite" data-testid="note-panel" className="rounded border-2 border-charcoal bg-white/70 p-3">
          {active ? (
            <>
              <h3 className="text-lg font-semibold" data-testid="note-title">{active.title}</h3>
              <NoteBody n={active} />
            </>
          ) : <p className="text-sm">Select a numbered point or a name in the list to read a short note with its sources.</p>}
        </section>
      </div>
    </div>
  );
}
