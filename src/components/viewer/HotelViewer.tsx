import { Mp4Writer } from "./mp4";
import { useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Html, OrbitControls } from "@react-three/drei";
import * as THREE from "three";
import type { ModelData, Palette, ResolvedNote } from "../../lib/model-schema";
import type { HaciendaLayout, HotelDims, TourStop, V3 } from "../../lib/hotelLayout";
import { formatSolarTime, sunPosition } from "../../lib/sun";
import { createEarthMaterial, texturesFromData, type EarthTextures } from "./earthMaterial";
import { TEXTURE_SIZES, type EarthData } from "./earthData";
import { requestEarthData } from "./earthPreload";
import { buildHall } from "./hallGeometry";
import { buildHotel } from "./hotelGeometry";
import { buildCampus } from "./campusGeometry";
import type { CampusDims, CampusLayout } from "../../lib/campusLayout";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { Reflector } from "three/addons/objects/Reflector.js";
import { frondTexture, leafTexture } from "./treeGeometry";
import * as Tx from "./textures";

export interface TourStopData extends TourStop { label: string; caption: string; hour: number }
export interface HotelViewerProps {
  layout: HaciendaLayout;
  dims: HotelDims;
  hallModel: ModelData;
  palette: Palette;
  sun: ModelData["sun"];
  sunSource: { label: string; section: string };
  notes: Record<string, ResolvedNote>;
  hotspots: { id: string; title: string }[];
  aerial: { position: V3; target: V3; fov: number };
  tour: TourStopData[];
  tourTitle: string;
  startTitle?: string; startText?: string;
  /** Shows a button that records the whole tour on the visitor's own computer and downloads it as a video file. */
  canRecord?: boolean;
  /** What the tour page is about, for the text under the picture. */
  tourIntro?: string;
  /** Only the picture and its controls: no explanations, captions, notes or hotspot lists on the page. */
  bare?: boolean;
  /** The campus: the wall, gate, car park and trees, with the full hall interior. Absent on the hotel page. */
  campus?: { layout: CampusLayout; dims: CampusDims; shadowHalf: [number, number] };

  anchors: Record<string, V3>;
  roomCount: number; roomsPerFloor: number;
}

declare global {
  interface Window { __hotel?: { snapshot: () => string; setHour: (h: number) => void; setRoofs: (on: boolean) => void; play: () => void; pause: () => void; next: () => void; prev: () => void; goto: (i: number) => void; jump: (i: number) => void; at: (i: number, t: number, phase?: "orbit" | "move" | "turn") => void; cam: (pos: [number, number, number], look: [number, number, number], fov?: number) => void; state: () => Record<string, unknown> } }
}
const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
/** Frame-by-frame recording: while `on`, the tour moves by `dt` only when a frame is asked for (`pending`), and the sun's hour follows the same clock. */
const REC = { on: false, dt: 1 / 30, pending: 0, time: 0 };
// One steady rhythm for the whole tour: the same walking speed, the same turning rate and the same orbit speed everywhere, each starting and ending gently.
const WALK_SPEED = 1.4, TURN_SECONDS = 14, ORBIT_RATE = 0.2;
/** Fraction (0..1) of a full turn done after `x` seconds of a turn lasting `T` seconds, speeding up and slowing down over `a` seconds and turning at a constant rate between. */
const trap = (x: number, T: number, a: number) => { const u = Math.max(0, Math.min(T, x)); return u < a ? (u * u) / (2 * a * (T - a)) : u > T - a ? 1 - ((T - u) * (T - u)) / (2 * a * (T - a)) : (u - a / 2) / (T - a); };
const smooth = (a: number, b: number, x: number) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };

/** Where the tour is. Lives in a ref so the camera can follow it every frame without re-rendering React. */
export interface TourCtl { idx: number; phase: "idle" | "fadeout" | "fadein" | "orbit" | "move" | "turn"; t: number; playing: boolean; fade: number; jumped: boolean }
export interface TourUi { idx: number; phase: TourCtl["phase"]; playing: boolean; fade: number }
interface Bridge { snapshot: () => string; invalidate: () => void; setDpr: (r: number) => void; at: (i: number, t: number, phase: "orbit" | "move" | "turn") => void; cam: (pos: [number, number, number], look: [number, number, number], fov?: number) => void; state: () => Record<string, unknown> }

type SceneProps = HotelViewerProps & { ctl: React.MutableRefObject<TourCtl>; onUi: (u: TourUi) => void; onHour: (h: number) => void; manual: "free" | "pano"; hour: number; roofsOn: boolean; activeId: string | null; onSelect: (id: string) => void; onReady: () => void; bridge: React.MutableRefObject<Bridge | null> };

function Scene(props: SceneProps) {
  const { layout, dims, hallModel, palette, sun: sunCfg, hour, roofsOn, activeId, aerial, tour, anchors, hotspots, onSelect, onReady, bridge, ctl, onUi, onHour, manual } = props;
  const { gl, scene, camera } = useThree();
  const invalidate = useThree((st) => st.invalidate);
  const setDprR = useThree((st) => st.setDpr);
  const reg = useRef<Record<string, THREE.Object3D | null>>({});
  const setRef = (k: string) => (o: THREE.Object3D | null) => { reg.current[k] = o; };
  const doorRef = useRef<Record<string, THREE.Object3D | null>>({}), doorOpen = useRef<Record<string, number>>({});
  const setDoor = (id: string) => (o: THREE.Object3D | null) => { doorRef.current[id] = o; };
  type AnyDoor = { id: string; centre: [number, number, number]; dir: 1 | -1; travel: number; glass: THREE.BufferGeometry; frame: THREE.BufferGeometry; handle: THREE.BufferGeometry; axis?: "x" | "z"; radius?: number; yTol?: number; mat?: string; swing?: { sign: 1 | -1; angle: number } };
  // reflections: a soft studio environment, so steel, glass, stone and polished wood reflect something and look real
  useEffect(() => {
    const pm = new THREE.PMREMGenerator(gl), env = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = env; scene.environmentIntensity = 0.28; invalidate();
    return () => { scene.environment = null; env.dispose(); pm.dispose(); };
  }, [gl, scene, invalidate]);

  type Built = { tex: EarthTextures; hotel: ReturnType<typeof buildHotel>; hall: ReturnType<typeof buildHall>; campus: ReturnType<typeof buildCampus> | null; mats: Record<string, any> };
  const [built, setBuilt] = useState<Built | null>(null);
  useEffect(() => {
    const hotel = buildHotel(layout, dims, palette.tile_size_m);
    const hall = buildHall(hallModel.dims, palette);
    const campus = props.campus ? buildCampus(props.campus.layout, props.campus.dims, palette.tile_size_m) : null;
    let current: EarthTextures | null = null, mats: Record<string, any> | null = null, timer = 0, dead = false;
    const apply = (data: EarthData) => {
      if (dead) return;
      const tex = texturesFromData(data);
      if (!mats) {
        const std = (hex: string, rough = 0.85, metal = 0, side: THREE.Side = THREE.FrontSide) => new THREE.MeshStandardMaterial({ color: hex, roughness: rough, metalness: metal, side });
        const glow = (hex: string) => new THREE.MeshBasicMaterial({ color: hex });
        // real-looking surfaces: each material has a texture drawn for it (grain, veining, weave, pebbling, brushing, tiling, paint) and a bump map from the same drawing
        const tx = (sf: Tx.Surface, rough: number, metal = 0, bump = 1, side: THREE.Side = THREE.FrontSide, offset = 0) => new THREE.MeshStandardMaterial({ map: sf.map, bumpMap: sf.bump, bumpScale: bump, roughness: rough, metalness: metal, side, polygonOffset: offset !== 0, polygonOffsetFactor: offset, polygonOffsetUnits: offset });
        const T = {
          oak: Tx.wood(28, 40, 1), walnut: Tx.wood(22, 22, 2), door: Tx.wood(20, 28, 3), marble: Tx.marble(76, 4, 42), dark: Tx.marble(24, 5, 46), deck: Tx.marble(68, 6, 55),
          plaster: Tx.plaster(34, 26, 74, 8), tad: Tx.plaster(30, 34, 60, 12), fabric: Tx.fabric(36, 14, 66, 13), leather: Tx.leather(24, 42, 34, 14), cushion: Tx.fabric(20, 24, 52, 15, 3),
          linen: Tx.fabric(40, 10, 80, 16, 3), rug: Tx.rugPattern(17), steel: Tx.steel(18), tileW: Tx.subwayTile(19), tileD: Tx.floorTile(20), drape: Tx.fabric(18, 22, 46, 21, 4), bark: Tx.bark(28, 24, 9), palm: Tx.palmBark(10),
        };
        mats = {
          earth: createEarthMaterial(tex, palette, palette.building_shades.hotel?.multiply ?? "#ffffff", 2 * dims.floor_height_m + 0.9, 0),
          hallEarth: createEarthMaterial(tex, palette, palette.building_shades.meeting_hall?.multiply ?? "#ffffff", hall.eaveY, hall.baseY),
          plaster: tx(T.plaster, 0.92, 0, 0.6), timber: tx(T.oak, 0.5, 0, 0.8), timberDark: tx(T.walnut, 0.45, 0, 0.8), leaf: tx(T.door, 0.5, 0, 0.8), tile: std("#94573f", 0.8, 0, THREE.DoubleSide),
          stone: tx(T.marble, 0.38, 0, 0.5, THREE.FrontSide, 1), deck: tx(T.deck, 0.6, 0, 0.5, THREE.FrontSide, -1), tadelakt: tx(T.tad, 0.28, 0, 0.5), poolTile: std("#5fa6b1", 0.35), linen: tx(T.linen, 0.9, 0, 1), rug: tx(T.rug, 1, 0, 0.8, THREE.FrontSide, -1),
          brass: std("#c8a24a", 0.35, 0.85, THREE.DoubleSide), foliage: std("#4f7a3a", 0.9), trunk: std("#5a4129", 0.9), boundary: std("#c8a24a", 0.4, 0.6), ground: std("#b4a07c", 1),
          water: new THREE.MeshStandardMaterial({ color: "#58b2c0", roughness: 0.08, metalness: 0.1, transparent: true, opacity: 0.72, emissive: new THREE.Color("#2aa6b8"), emissiveIntensity: 0 }),
          glass: new THREE.MeshStandardMaterial({ color: "#a9c4cc", roughness: 0.04, metalness: 0.1, envMapIntensity: 1.4, transparent: true, opacity: 0.14, emissive: new THREE.Color("#ffcf8a"), emissiveIntensity: 0, depthWrite: false }),
          glow: glow("#ffd9a0"),
          stoneDark: tx(T.dark, 0.25, 0, 0.4, THREE.FrontSide, -1), steel: tx(T.steel, 0.32, 0.75, 0.4), fabric: tx(T.fabric, 0.95, 0, 1.2), sofa: tx(T.leather, 0.45, 0, 1.4), cushion: tx(T.cushion, 0.95, 0, 1.2),
          drape: tx(T.drape, 1, 0, 1, THREE.DoubleSide), tileW: tx(T.tileW, 0.2, 0, 1.2), tileD: tx(T.tileD, 0.3, 0, 0.8), ceramic: std("#d6cfbf", 0.25),
          shade: new THREE.MeshStandardMaterial({ color: "#f4e4c1", roughness: 0.9, emissive: new THREE.Color("#ffcf8a"), emissiveIntensity: 0.55, side: THREE.DoubleSide, transparent: true, opacity: 0.93 }),
          art0: new THREE.MeshStandardMaterial({ map: Tx.painting("landscape", 31), roughness: 0.75 }), art1: new THREE.MeshStandardMaterial({ map: Tx.painting("abstract", 47), roughness: 0.75 }), art2: new THREE.MeshStandardMaterial({ map: Tx.painting("botanical", 59), roughness: 0.75 }),
          palmTrunk: tx(T.palm, 0.95, 0, 1.2),
          mirror: new THREE.MeshStandardMaterial({ color: "#e9eef0", roughness: 0.06, metalness: 0.8, envMapIntensity: 2.6 }),
          tv: new THREE.MeshStandardMaterial({ color: "#0b0b0e", roughness: 0.18, metalness: 0.3, emissive: new THREE.Color("#10151c"), emissiveIntensity: 0.6 }),
          curtain: new THREE.MeshStandardMaterial({ color: "#f6f1e6", roughness: 1, transparent: true, opacity: 0.38, side: THREE.DoubleSide, depthWrite: false }),
          bark: tx(T.bark, 0.95, 0, 1.6), core: std("#2d4d22", 1), grass: std("#5f8b3d", 1), soil: std("#6b4f35", 1),
          flowerA: std("#e0789a", 0.8), flowerB: std("#f2c94c", 0.8), flowerC: std("#cdb9ea", 0.8),
          fronds: new THREE.MeshStandardMaterial({ map: frondTexture(), alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.85 }),
          // the campus: the wall in a slightly deeper shade of the same earth, the road, cars, fruit, and the inside of the hall
          campusEarth: createEarthMaterial(tex, palette, palette.building_shades.perimeter_wall?.multiply ?? "#ffffff", props.campus ? props.campus.dims.wall_height_m : 4, 0),
          asphalt: std("#3b3a38", 0.95), paint: std("#d4d0c2", 0.75), carGlass: new THREE.MeshStandardMaterial({ color: "#1c2a33", roughness: 0.05, metalness: 0.4 }), tyre: std("#161616", 0.85), rim: std("#b9bcc0", 0.25, 0.9), tail: new THREE.MeshStandardMaterial({ color: "#7d0f12", roughness: 0.3, emissive: "#3a0507" }),
          car0: std("#f1efe9", 0.35, 0.3), car1: std("#8e9296", 0.35, 0.5), car2: std("#26292e", 0.3, 0.5), car3: std("#9b3b27", 0.35, 0.4),
          fruit0: std("#d9902b", 0.6), fruit1: std("#8fbf3a", 0.6), fruit2: std("#e8d44a", 0.6), fruit3: std("#e8812a", 0.6),
          seatLeather: std("#8c4330", 0.55), slat: std("#5e3f27", 0.5), ceilingBack: std("#3a281b", 1, 0, THREE.DoubleSide), ceilingSlat: std("#8f6a43", 0.5), ceilingRing: std("#a67c4d", 0.5, 0, THREE.DoubleSide),
          stepLight: glow("#ffd9a0"), oculus: new THREE.MeshBasicMaterial({ color: "#ffe6bd", side: THREE.DoubleSide }), cove: glow("#ffd29a"), bulb: glow("#ffe3b0"),
          leaves: new THREE.MeshStandardMaterial({ map: leafTexture(), alphaTest: 0.5, alphaToCoverage: true, vertexColors: true, side: THREE.DoubleSide, roughness: 0.85 }),
          // meeting hall
          plinth: std("#9a8366", 0.95), hallRoof: std("#6a5547", 0.6, 0.15, THREE.DoubleSide), fascia: std("#7d5a38", 0.55, 0, THREE.DoubleSide), platform: std("#b3a483", 0.6), trim: std("#a8977a", 0.7),
          rampStone: std("#b3a483", 0.65, 0, THREE.DoubleSide), carpet: std("#9b1c1c", 0.95, 0, THREE.DoubleSide), tier: std("#ae9d7a", 0.7), stageM: std("#8a6642", 0.45),
        };
        // paint and stone straight from the texture are too bright under the sun: bring them down to the tone of real plaster, tile and limestone
        for (const k of ["plaster", "stone", "tileW", "tileD", "tadelakt", "linen", "fabric", "ceramic", "deck", "paint"]) mats[k].color?.multiplyScalar(0.82);
        current = tex;
        setBuilt({ tex, hotel, hall, campus, mats });
      } else {
        for (const m of [mats.earth, mats.hallEarth]) { m.map = tex.map; m.normalMap = tex.normalMap; m.roughnessMap = tex.roughnessMap; m.needsUpdate = true; }
        current?.dispose(); current = tex;
      }
      invalidate();
    };
    void requestEarthData(palette, TEXTURE_SIZES.draft).then((data) => { apply(data); timer = window.setTimeout(() => { void requestEarthData(palette, TEXTURE_SIZES.full).then(apply); }, 300); });
    return () => { dead = true; window.clearTimeout(timer); current?.dispose(); };
  }, [layout, dims, hallModel, palette, invalidate]);

  const sun = useMemo(() => sunPosition(sunCfg.latitude_deg, sunCfg.day_of_year, hour), [sunCfg, hour]);
  const alt = sun.altitudeDeg, day = smooth(-2, 12, alt), night = 1 - smooth(-9, 3, alt);
  const bg = useMemo(() => { const c = new THREE.Color(); c.set("#0f1624").lerp(new THREE.Color("#e7b98a"), smooth(-9, 0, alt)).lerp(new THREE.Color("#a9cde0"), smooth(0, 14, alt)); return c; }, [alt]);
  const sunRef = useRef<THREE.DirectionalLight>(null);
  const mid = useMemo<V3>(() => [layout.site.w / 2, 0, layout.site.d / 2], [layout]);
  useEffect(() => {
    const l = sunRef.current; if (!l) return;
    l.position.set(mid[0] + sun.direction[0] * 90, Math.max(2, sun.direction[1] * 90), mid[2] + sun.direction[2] * 90);
    l.target.position.set(mid[0], 0, mid[2]); l.target.updateMatrixWorld(); invalidate();
  }, [sun, mid, invalidate]);
  useEffect(() => { if (!built) return; built.mats.glass.emissiveIntensity = night * 0.9; built.mats.water.emissiveIntensity = night * 0.6; invalidate(); }, [night, built, invalidate]);
  // every door of the scene: the hotel's, the campus gates, and the hall entrance (moved to where the hall stands)
  // the bathroom mirror is a real reflection: the room is drawn a second time from the mirrored camera, but only while the camera is close enough to see it
  const mirrorObj = useMemo(() => {
    if (!built) return null; const m = built.hotel.vanityMirror; if (!(m.u[1] > m.u[0])) return null;
    const w = m.u[1] - m.u[0], hh = m.y[1] - m.y[0];
    const r = new Reflector(new THREE.PlaneGeometry(w, hh), { textureWidth: 1024, textureHeight: Math.round((1024 * hh) / w), color: 0xdde3e6, clipBias: 0.002 });
    r.position.set((m.u[0] + m.u[1]) / 2, (m.y[0] + m.y[1]) / 2, m.v); r.rotation.y = Math.PI; r.visible = false; return r;
  }, [built]);
  const allDoors = useMemo<AnyDoor[]>(() => !built ? [] : [
    ...built.hotel.doors, ...(built.campus?.doors ?? []),
    ...built.hall.entranceDoors.map((d) => ({ ...d, centre: [d.centre[0] + layout.hall.cx, d.centre[1], d.centre[2] + layout.hall.cz] as [number, number, number], yTol: 2.8, mat: "timber" })),
  ], [built, layout]);
  // the inside of the hall: seats, slats and ceiling slats are instanced
  useEffect(() => {
    if (!built || !props.campus) return;
    const put = (key: string, mats: THREE.Matrix4[]) => { const m = reg.current[key] as THREE.InstancedMesh | null; if (!m) return; mats.forEach((mx, i) => m.setMatrixAt(i, mx)); m.instanceMatrix.needsUpdate = true; };
    put("seatLeather", built.hall.seatMatrices); put("seatTimber", built.hall.seatMatrices); put("slats", built.hall.slatMatrices); put("ceilingSlats", built.hall.ceilingSlatMatrices); invalidate();
  }, [built]); // eslint-disable-line react-hooks/exhaustive-deps
  // the campus has too many lamps for one scene; the four nearest to the camera are lit
  const campusLight = useRef<(THREE.PointLight | null)[]>([]);
  const lampSlots = useRef<{ idx: number; cur: number }[]>([]);
  const smDir = useRef(new THREE.Vector3()), dtRef = useRef(0.016), walkClock = useRef(0);
  const campusLamps = useMemo<V3[]>(() => built?.campus ? [...built.campus.lights, ...built.hall.lightPositions.map((q) => [q[0] + layout.hall.cx, q[1], q[2] + layout.hall.cz] as V3), ...built.hotel.courtLights, ...built.hotel.roomLights] : [], [built, layout]);

  // ---- the tour: walk the path of each stop, stand still and turn right round, then go on to the next stop
  const target = useRef(new THREE.Vector3(...aerial.target));
  const controls = useRef<any>(null);
  const first = useRef(true);
  const [markersOn, setMarkersOn] = useState(false);
  const curves = useMemo(() => tour.map((st) => { if (!st.walk) return null; const pts = st.walk.map((p) => new THREE.Vector3(...p)); const curve = new THREE.CatmullRomCurve3(pts, false, "centripetal", 0.5); return { curve, len: curve.getLength() }; }), [tour]);
  const lastKey = useRef("");
  const publish = (force = false) => { const c = ctl.current, key = `${c.idx}|${c.phase}|${c.playing}`; if (force || key !== lastKey.current) { lastKey.current = key; onUi({ idx: c.idx, phase: c.phase, playing: c.playing, fade: c.fade }); } };
  const setFov = (f: number) => { const cam = camera as THREE.PerspectiveCamera; if (Math.abs(cam.fov - f) > 0.01) { cam.fov = f; cam.updateProjectionMatrix(); } };
  const look = (pos: THREE.Vector3, dir: THREE.Vector3, tiny: boolean) => {
    camera.position.copy(pos); target.current.copy(pos).addScaledVector(dir, tiny ? 0.03 : 1);
    if (controls.current) { controls.current.target.copy(target.current); controls.current.update(); } else camera.lookAt(target.current);
  };
  const begin = (i: number, cutIn: boolean) => {                                  // start stop i, fading if the camera has to be moved
    const c = ctl.current; c.idx = i; c.t = 0; c.jumped = false;
    onHour(tour[i]!.hour);
    if (cutIn && c.phase !== "idle") { c.phase = "fadeout"; c.fade = 0; } else c.phase = tour[i]!.orbit ? "orbit" : "move";
    publish(true);
  };
  const place = (i: number, t: number, phase: "orbit" | "move" | "turn") => {      // put the camera where the stop is at progress t
    const st = tour[i]!, v = new THREE.Vector3();
    if (phase === "orbit" && st.orbit) {
      const o = st.orbit, th = o.from + o.sweep * t;                                  // constant angular speed
      v.set(o.centre[0] + o.radius * Math.cos(th), o.height - 5 * t, o.centre[2] + o.radius * Math.sin(th));
      camera.position.copy(v); target.current.set(...o.centre);
      if (controls.current) { controls.current.target.copy(target.current); controls.current.update(); } else camera.lookAt(target.current);
      setFov(50); return;
    }
    const cv = curves[i]; if (!cv || !st.walk) return;
    setFov(66);                                                                   // one field of view all through the video
    const fin = new THREE.Vector3(...(st.look ?? [-1, -0.05, 0])).normalize();
    if (phase === "turn") {
      const yaw = Math.atan2(fin.z, fin.x) + Math.PI * 2 * t, cp = Math.cos(Math.asin(clamp01(Math.abs(fin.y)) * Math.sign(fin.y)));
      const e = trap(t * TURN_SECONDS, TURN_SECONDS, 1.2), yaw2 = Math.atan2(fin.z, fin.x) + Math.PI * 2 * e, dirT = new THREE.Vector3(Math.cos(yaw2) * cp, fin.y, Math.sin(yaw2) * cp).normalize();
      void yaw; smDir.current.copy(dirT); look(cv.curve.getPointAt(1), dirT, true); return;
    }
    const pos = cv.curve.getPointAt(Math.min(1, t)), tan = cv.curve.getTangentAt(Math.min(1, t));
    const dir = new THREE.Vector3(tan.x, tan.y * 0.2, tan.z).normalize();
    if (st.look) dir.lerp(fin, smooth(0.85, 1, t)).normalize();
    // steady camera: the view direction follows the path through a low-pass filter, so corners, stairs and doorways never jerk the picture
    const sm = smDir.current;
    if (sm.lengthSq() < 1e-6 || (t <= 1e-4 && st.cut)) sm.copy(dir); else sm.lerp(dir, 1 - Math.exp(-dtRef.current / 0.4)).normalize();
    look(pos, sm, true);
  };
  const advance = () => {
    const c = ctl.current;
    if (c.idx + 1 >= tour.length) { c.playing = false; c.phase = "idle"; c.fade = 0; publish(true); return; }
    const nx = tour[c.idx + 1]!, prevEnd = tour[c.idx]!;
    const chained = !nx.cut && !!nx.walk && !!prevEnd.walk;
    begin(c.idx + 1, !chained);
  };
  useFrame((st, dtRaw) => {
    let dt = Math.min(dtRaw, 0.1);                                               // a slow frame must not make the tour jump ahead
    if (REC.on) { if (REC.pending > 0) { dt = REC.dt; REC.pending--; REC.time += dt; } else dt = 0; }
    if (mirrorObj) { const near = camera.position.distanceTo(mirrorObj.position) < 9 && Math.abs(camera.position.y - mirrorObj.position.y) < 2.6 && Math.abs(camera.position.z - mirrorObj.position.z) < 6; if (mirrorObj.visible !== near) { mirrorObj.visible = near; st.invalidate(); } }
    dtRef.current = dt;
    const c = ctl.current, stop = c.idx >= 0 ? tour[c.idx] : undefined;
    if (campusLamps.length) {
      // the four lamps that light the scene follow the camera, but a lamp is never switched on or off in one frame: each fades out before its slot takes another lamp
      const cp = camera.position, near4 = campusLamps.map((q, i) => ({ i, d: (q[0] - cp.x) ** 2 + (q[1] - cp.y) ** 2 + (q[2] - cp.z) ** 2 })).sort((a, b) => a.d - b.d).slice(0, 4).map((o) => o.i);
      const slots = lampSlots.current; while (slots.length < 4) slots.push({ idx: -1, cur: 0 });
      const held = new Set(slots.map((sl) => sl.idx));
      slots.forEach((sl, k) => {
        const want = sl.idx >= 0 && near4.includes(sl.idx) ? 1 : 0;
        sl.cur += (want - sl.cur) * Math.min(1, dt * 4);
        if (!want && sl.cur < 0.03) { const free = near4.find((i) => !held.has(i)); if (free !== undefined) { held.delete(sl.idx); sl.idx = free; held.add(free); } else sl.cur = 0; }
        const L = campusLight.current[k], q = sl.idx >= 0 ? campusLamps[sl.idx]! : null;
        if (L && q) { L.position.set(q[0], q[1], q[2]); L.intensity = 38 * Math.max(night, 0.35) * (sl.idx >= 0 && near4.includes(sl.idx) ? Math.max(sl.cur, 0.05) : sl.cur); } else if (L) L.intensity = 0;
        if (!want || sl.cur < 0.98) st.invalidate();
      });
    }
    // doors open as the camera comes near and close again when it leaves: they slide, except the main gate, whose leaves swing inwards on hinges
    for (const d of allDoors) {
      const g = doorRef.current[d.id]; if (!g) continue;
      const dx = camera.position.x - d.centre[0], dz = camera.position.z - d.centre[2], r = d.radius ?? 3.4, yTol = d.yTol ?? (d.radius ? 9 : 2.6);
      const near = (d.axis === "x" ? Math.hypot(dx, dz) : Math.hypot(dx * 0.8, dz)) < r && Math.abs(camera.position.y - d.centre[1]) < yTol ? 1 : 0;
      const cur = doorOpen.current[d.id] ?? 0, nxt = cur + (near - cur) * Math.min(1, dt * (d.swing ? 1.4 : 3.2));
      if (Math.abs(nxt - cur) > 0.0005) {
        doorOpen.current[d.id] = nxt;
        if (d.swing) g.rotation.y = d.swing.sign * d.swing.angle * nxt;
        else if (d.axis === "x") g.position.x = d.centre[0] + d.dir * d.travel * nxt; else g.position.z = d.centre[2] + d.dir * d.travel * nxt;
      }
      if (Math.abs(near - nxt) > 0.004) st.invalidate();
    }
    { const cam = camera as THREE.PerspectiveCamera, near = c.playing && stop && !stop.orbit && (c.phase === "move" || c.phase === "turn") ? 0.1 : c.playing ? 0.45 : manual === "pano" ? 0.1 : 0.4; if (Math.abs(cam.near - near) > 0.001) { cam.near = near; cam.updateProjectionMatrix(); } }
    if (stop && c.playing) {
      st.invalidate();
      if (c.phase === "fadeout") { c.fade = Math.min(1, c.fade + dt / 0.45); onUi({ idx: c.idx, phase: c.phase, playing: true, fade: c.fade }); if (c.fade >= 1) { c.phase = "fadein"; c.t = 0; place(c.idx, 0, stop.orbit ? "orbit" : "move"); } }
      else if (c.phase === "fadein") { c.fade = Math.max(0, c.fade - dt / 0.6); place(c.idx, 0, stop.orbit ? "orbit" : "move"); onUi({ idx: c.idx, phase: c.phase, playing: true, fade: c.fade }); if (c.fade <= 0) { c.phase = stop.orbit ? "orbit" : "move"; publish(true); } }
      else if (c.phase === "orbit" && stop.orbit) { c.t = Math.min(1, c.t + (dt * ORBIT_RATE) / Math.max(0.5, Math.abs(stop.orbit.sweep))); place(c.idx, c.t, "orbit"); if (c.t >= 1) advance(); }
      else if (c.phase === "move" && curves[c.idx]) { const cv = curves[c.idx]!; if (c.t <= 0) walkClock.current = 0; walkClock.current += dt; const rem = (1 - c.t) * cv.len, ramp = Math.max(0.12, Math.min(1, walkClock.current / 1.5, rem / (WALK_SPEED * 0.75))); c.t = Math.min(1, c.t + (dt * WALK_SPEED * ramp) / cv.len); place(c.idx, c.t, "move"); if (c.t >= 1) { if (stop.turnSeconds) { c.phase = "turn"; c.t = 0; publish(true); } else advance(); } }
      else if (c.phase === "turn" && stop.turnSeconds) { c.t = Math.min(1, c.t + dt / TURN_SECONDS); place(c.idx, c.t, "turn"); if (c.t >= 1) advance(); }
    } else if (stop && c.jumped) {                                              // jumped to a stop and paused: stand there and look as the stop does
      c.jumped = false; place(c.idx, c.phase === "turn" ? 0 : 0.5, c.phase === "orbit" ? "orbit" : c.phase === "turn" ? "turn" : "move"); st.invalidate();
    }
    if (first.current && built) {
      camera.position.set(...aerial.position); target.current.set(...aerial.target); setFov(aerial.fov);
      if (controls.current) { controls.current.target.copy(target.current); controls.current.update(); }
      first.current = false; onReady(); setMarkersOn(true);
    }
  });
  useEffect(() => {
    bridge.current = {
      snapshot: () => { gl.render(scene, camera); return gl.domElement.toDataURL("image/png"); },
      invalidate: () => invalidate(), setDpr: (r: number) => setDprR(r),
      at: (i, t, phase) => { ctl.current.idx = i; ctl.current.phase = phase; place(i, t, phase); invalidate(); },
      // for inspection only: put the camera anywhere and look at a point (used by scripts/_stills.mjs to check the model from any side)
      cam: (pos, lookAt, fov = 60) => { camera.position.set(...pos); target.current.set(...lookAt); if (controls.current) { controls.current.target.copy(target.current); controls.current.update(); } else camera.lookAt(target.current); setFov(fov); invalidate(); },
      state: () => ({ doors: Object.fromEntries(allDoors.map((d) => [d.id, doorOpen.current[d.id] ?? 0])), camera: camera.position.toArray(), parts: Object.fromEntries(Object.entries(reg.current).filter(([, o]) => o).map(([k, o]) => [k, !!o!.visible])), night, hour, stop: ctl.current.idx, phase: ctl.current.phase, fov: (camera as THREE.PerspectiveCamera).fov }),
    };
    return () => { bridge.current = null; };
  });

  const sunI = 2.3 * smooth(0, 25, alt);
  const warm = new THREE.Color("#ffd9a8").lerp(new THREE.Color("#fff4e0"), smooth(5, 35, alt));
  const pano = manual === "pano";
  const markerStyle = (active: boolean): React.CSSProperties => ({ width: 28, height: 28, borderRadius: 14, border: "2px solid #2b2623", background: active ? "#a8472a" : "#f3e9d8", color: active ? "#fff" : "#2b2623", fontWeight: 700, fontSize: 13, cursor: "pointer", boxShadow: "0 1px 4px rgba(0,0,0,.4)" });
  const occluders = ["earth", "plaster", "tile", "hallEarth"].map((k) => ({ get current() { return reg.current[k] ?? null; } })) as unknown as React.RefObject<THREE.Object3D>[];
  const glowTint = (hex: string) => new THREE.Color(hex).multiplyScalar(0.55 + 0.45 * Math.max(night, 0.6));

  return (
    <>
      <color attach="background" args={[bg]} />
      <fog attach="fog" args={[bg, 160, 340]} />
      <hemisphereLight args={["#cfe0ea", "#b39a72", 0.22 + 0.55 * day + 0.08 * night]} />
      <ambientLight intensity={0.1 + 0.2 * day} />
      <directionalLight ref={sunRef} color={warm} intensity={sunI} castShadow shadow-mapSize={[2048, 2048]} shadow-bias={-0.0004} shadow-normalBias={0.06}
        shadow-camera-left={-(props.campus ? props.campus.shadowHalf[0] : layout.site.w / 2 + 12)} shadow-camera-right={props.campus ? props.campus.shadowHalf[0] : layout.site.w / 2 + 12} shadow-camera-top={props.campus ? props.campus.shadowHalf[1] : layout.site.d / 2 + 22} shadow-camera-bottom={-(props.campus ? props.campus.shadowHalf[1] : layout.site.d / 2 + 22)} shadow-camera-near={1} shadow-camera-far={260} />
      <directionalLight position={[-20, 25, 10]} color="#8aa0c8" intensity={0.5 * night} />
      {props.campus && [0, 1, 2, 3].map((i) => <pointLight key={`cl${i}`} ref={(o) => { campusLight.current[i] = o; }} color="#ffcf8a" intensity={0} distance={20} decay={2} />)}
      {!props.campus && built?.hotel.courtLights.slice(0, 3).map((p, i) => <pointLight key={i} position={p} color="#ffcf8a" intensity={34 * Math.max(night, 0.15)} distance={16} decay={2} />)}
      {!props.campus && built?.hotel.roomLights.filter((_, i) => i !== 3).map((p, i) => <pointLight key={`r${i}`} position={p} color="#ffd9a0" intensity={i < 2 ? 14 : 30} distance={i < 2 ? 6 : 12} decay={2} />)}

      {built && (() => { const h = built.hotel, hl = built.hall, M = built.mats; M.glow.color.copy(glowTint("#ffd9a0")); return (
      <>
        <mesh rotation-x={-Math.PI / 2} position={[mid[0], -0.22, mid[2]]} receiveShadow material={M.ground}><planeGeometry args={[600, 600]} /></mesh>
        <group>
          <mesh ref={setRef("earth")} geometry={h.earth} material={M.earth} castShadow receiveShadow />
          <mesh ref={setRef("plaster")} geometry={h.plaster} material={M.plaster} castShadow receiveShadow />
          <mesh ref={setRef("timber")} geometry={h.timber} material={M.timber} castShadow receiveShadow />
          <mesh ref={setRef("timberDark")} geometry={h.timberDark} material={M.timberDark} castShadow receiveShadow />
          <mesh ref={setRef("leaf")} geometry={h.leaf} material={M.leaf} castShadow />
          <mesh ref={setRef("tile")} geometry={h.tile} material={M.tile} castShadow receiveShadow visible={roofsOn} />
          <mesh ref={setRef("stone")} geometry={h.stone} material={M.stone} castShadow receiveShadow />
          <mesh ref={setRef("deck")} geometry={h.deck} material={M.deck} castShadow receiveShadow />
          <mesh ref={setRef("tadelakt")} geometry={h.tadelakt} material={M.tadelakt} receiveShadow />
          <mesh ref={setRef("poolTile")} geometry={h.poolTile} material={M.poolTile} receiveShadow />
          <mesh ref={setRef("water")} geometry={h.water} material={M.water} renderOrder={2} />
          <mesh ref={setRef("glass")} geometry={h.glass} material={M.glass} renderOrder={2} />
          <mesh ref={setRef("brass")} geometry={h.brass} material={M.brass} castShadow />
          <mesh ref={setRef("linen")} geometry={h.linen} material={M.linen} castShadow receiveShadow />
          <mesh ref={setRef("rug")} geometry={h.rug} material={M.rug} receiveShadow />
          <mesh ref={setRef("foliage")} geometry={h.foliage} material={M.foliage} castShadow receiveShadow />
          <mesh ref={setRef("stoneDark")} geometry={h.stoneDark} material={M.stoneDark} castShadow receiveShadow />
          <mesh ref={setRef("steel")} geometry={h.steel} material={M.steel} castShadow receiveShadow />
          <mesh ref={setRef("fabric")} geometry={h.fabric} material={M.fabric} castShadow receiveShadow />
          <mesh ref={setRef("sofa")} geometry={h.sofa} material={M.sofa} castShadow receiveShadow />
          <mesh ref={setRef("cushion")} geometry={h.cushion} material={M.cushion} castShadow receiveShadow />
          <mesh ref={setRef("mirror")} geometry={h.mirror} material={M.mirror} />
          {mirrorObj && <primitive object={mirrorObj} />}
          <mesh ref={setRef("tv")} geometry={h.tv} material={M.tv} />
          <mesh ref={setRef("curtain")} geometry={h.curtain} material={M.curtain} renderOrder={3} />
          <mesh ref={setRef("bark")} geometry={h.bark} material={M.bark} castShadow receiveShadow />
          <mesh ref={setRef("leaves")} geometry={h.leaves} material={M.leaves} castShadow receiveShadow />
          <mesh ref={setRef("core")} geometry={h.core} material={M.core} castShadow receiveShadow />
          <mesh ref={setRef("fronds")} geometry={h.fronds} material={M.fronds} castShadow receiveShadow />
          <mesh ref={setRef("palmTrunk")} geometry={h.palmTrunk} material={M.palmTrunk} castShadow receiveShadow />
          <mesh ref={setRef("ceramic")} geometry={h.ceramic} material={M.ceramic} castShadow receiveShadow />
          <mesh ref={setRef("shade")} geometry={h.shade} material={M.shade} />
          <mesh ref={setRef("drape")} geometry={h.drape} material={M.drape} castShadow receiveShadow />
          <mesh ref={setRef("tileW")} geometry={h.tileW} material={M.tileW} receiveShadow />
          <mesh ref={setRef("tileD")} geometry={h.tileD} material={M.tileD} receiveShadow />
          <mesh ref={setRef("art0")} geometry={h.art0} material={M.art0} />
          <mesh ref={setRef("art1")} geometry={h.art1} material={M.art1} />
          <mesh ref={setRef("art2")} geometry={h.art2} material={M.art2} />
          <mesh ref={setRef("grass")} geometry={h.grass} material={M.grass} receiveShadow />
          <mesh ref={setRef("soil")} geometry={h.soil} material={M.soil} receiveShadow />
          <mesh ref={setRef("flowerA")} geometry={h.flowerA} material={M.flowerA} castShadow />
          <mesh ref={setRef("flowerB")} geometry={h.flowerB} material={M.flowerB} castShadow />
          <mesh ref={setRef("flowerC")} geometry={h.flowerC} material={M.flowerC} castShadow />
          <mesh ref={setRef("trunk")} geometry={h.trunk} material={M.trunk} castShadow />
          <mesh ref={setRef("glow")} geometry={h.glow} material={M.glow} />
          <mesh ref={setRef("boundary")} geometry={h.boundary} material={M.boundary} />
        </group>
        {built.campus && (
          <group>
            {Object.entries(built.campus.geo).map(([k, g]) => g.attributes.position && g.attributes.position.count > 0 ? <mesh key={k} geometry={g} material={M[k === "earth" ? "campusEarth" : k] ?? M.stone} castShadow={!["grass", "asphalt", "paint", "glow", "water", "soil"].includes(k)} receiveShadow={!["glow", "glass"].includes(k)} renderOrder={k === "glass" ? 2 : 0} /> : null)}
          </group>
        )}
        {allDoors.map((d) => (
          <group key={d.id} ref={setDoor(d.id)} position={d.centre}>
            {d.glass.attributes.position && d.glass.attributes.position.count > 0 && <mesh geometry={d.glass} material={M.glass} renderOrder={2} />}
            <mesh geometry={d.frame} material={M[d.mat ?? "timber"] ?? M.timber} castShadow />
            <mesh geometry={d.handle} material={M.brass} castShadow />
          </group>
        ))}
        <group position={[layout.hall.cx, 0, layout.hall.cz]}>
          {props.campus && (
            <>
              <mesh geometry={hl.platformInlay} material={M.brass} />
              <mesh geometry={hl.stageSteps} material={M.stageM} castShadow receiveShadow />
              <mesh geometry={hl.stageRamp} material={M.stageM} castShadow receiveShadow />
              <mesh geometry={hl.plasterSkin} material={M.plaster} receiveShadow />
              <instancedMesh frustumCulled={false} ref={setRef("seatLeather")} args={[hl.seatLeather, M.seatLeather, hl.seatCount]} castShadow receiveShadow />
              <instancedMesh frustumCulled={false} ref={setRef("seatTimber")} args={[hl.seatTimber, M.timberDark, hl.seatCount]} castShadow />
              <instancedMesh frustumCulled={false} ref={setRef("slats")} args={[hl.slatGeo, M.slat, hl.slatMatrices.length]} receiveShadow />
              <mesh geometry={hl.ceilingBacking} material={M.ceilingBack} castShadow />
              <instancedMesh frustumCulled={false} ref={setRef("ceilingSlats")} args={[hl.ceilingSlatGeo, M.ceilingSlat, hl.ceilingSlatMatrices.length]} />
              <mesh geometry={hl.ceilingRings} material={M.ceilingRing} />
              <mesh geometry={hl.brassRing} material={M.brass} /><mesh geometry={hl.oculusGlow} material={M.oculus} /><mesh geometry={hl.coveLight} material={M.cove} />
              <mesh geometry={hl.pendantStems} material={M.brass} /><mesh geometry={hl.pendantBulbs} material={M.bulb} /><mesh geometry={hl.stepLights} material={M.stepLight} />
            </>
          )}
          <mesh geometry={hl.plinth} material={M.plinth} castShadow receiveShadow />
          <mesh ref={setRef("hallEarth")} geometry={hl.earth} material={M.hallEarth} castShadow receiveShadow />
          <mesh geometry={hl.stageWall} material={M.hallEarth} castShadow receiveShadow />
          <mesh geometry={hl.bondBeam} material={M.timber} castShadow receiveShadow />
          <mesh geometry={hl.glass} material={M.glass} renderOrder={2} />
          <mesh geometry={hl.frames} material={M.timber} castShadow receiveShadow />
          <mesh ref={setRef("hallRoof")} geometry={hl.roofCone} material={M.hallRoof} castShadow receiveShadow visible={roofsOn} />
          <mesh geometry={hl.fascia} material={M.fascia} castShadow visible={roofsOn} />
          <mesh geometry={hl.floor} material={M.stone} receiveShadow />
          <mesh geometry={hl.stage} material={M.stageM} castShadow receiveShadow />
          {hl.tierRows.map((g, k) => <mesh key={k} geometry={g} material={M.tier} castShadow receiveShadow />)}
          <mesh geometry={hl.podium} material={M.platform} castShadow receiveShadow />
          <mesh geometry={hl.platformTrim} material={M.trim} castShadow receiveShadow />
          <mesh geometry={hl.platformInlay} material={M.brass} />
          <mesh geometry={hl.stairsOut} material={M.platform} castShadow receiveShadow />
          <mesh geometry={hl.ramp} material={M.rampStone} castShadow receiveShadow />
          <mesh geometry={hl.rails} material={M.brass} castShadow />
          <mesh geometry={hl.carpet} material={M.carpet} receiveShadow />
          <mesh geometry={hl.toiletWalls} material={M.stone} castShadow receiveShadow />
          <mesh geometry={hl.toiletRoof} material={M.trim} castShadow receiveShadow />
          <mesh geometry={hl.toiletDoors} material={M.stageM} castShadow />
        </group>
        {markersOn && !props.campus && !ctl.current.playing && hotspots.map((hs, i) => anchors[hs.id] && (
          <Html key={hs.id} position={anchors[hs.id]!} center zIndexRange={[20, 0]} occlude={occluders}>
            <button type="button" data-testid="hotel-hotspot-marker" data-hotspot={hs.id} aria-label={`Hotspot ${i + 1}: ${hs.title}`} style={markerStyle(activeId === hs.id)} onClick={() => onSelect(hs.id)}>{i + 1}</button>
          </Html>
        ))}
      </>
      ); })()}
      <OrbitControls ref={controls} makeDefault enabled={!ctl.current.playing} enableDamping dampingFactor={0.08} minDistance={pano ? 0.005 : 0.3} maxDistance={pano ? 0.08 : 160} enableZoom={!pano} enablePan={!pano}
        rotateSpeed={pano ? -0.45 : 1} minPolarAngle={pano ? 0.05 : 0} maxPolarAngle={pano ? Math.PI - 0.05 : Math.PI / 2 - 0.01} />
    </>
  );
}

export default function HotelViewer(props: HotelViewerProps) {
  const { notes, hotspots, sun: sunCfg, sunSource, tour, tourTitle } = props;
  const wrapRef = useRef<HTMLDivElement>(null);
  const [hour, setHour] = useState(tour[0]!.hour);
  const [roofsOn, setRoofsOn] = useState(true);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [webgl, setWebgl] = useState(true);
  const [fs, setFs] = useState(false);
  const ctl = useRef<TourCtl>({ idx: -1, phase: "idle", t: 0, playing: false, fade: 0, jumped: false });
  const [ui, setUi] = useState<TourUi>({ idx: -1, phase: "idle", playing: false, fade: 0 });
  const bridge = useRef<Bridge | null>(null);
  const hourRef = useRef(hour);
  const tween = useRef(0);
  const sun = useMemo(() => sunPosition(sunCfg.latitude_deg, sunCfg.day_of_year, hour), [sunCfg, hour]);

  useEffect(() => {
    const c = document.createElement("canvas");
    if (!(c.getContext("webgl2") || c.getContext("webgl"))) setWebgl(false);
    const onFs = () => setFs(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", onFs);
    return () => { document.removeEventListener("fullscreenchange", onFs); cancelAnimationFrame(tween.current); };
  }, []);
  const setH = (h: number) => { hourRef.current = h; setHour(h); };
  const tweenHour = (to: number) => {                                           // the sun moves smoothly from one stop's hour to the next
    cancelAnimationFrame(tween.current);
    const clock = () => (REC.on ? REC.time * 1000 : performance.now()), from = hourRef.current, t0 = clock();
    const step = () => { const u = Math.min(1, (clock() - t0) / 2500); setH(from + (to - from) * u * u * (3 - 2 * u)); if (u < 1) tween.current = requestAnimationFrame(step); };
    step();
  };
  const onUi = (u: TourUi) => setUi(u);
  const poke = () => bridge.current && window.dispatchEvent(new Event("resize"));
  const startStop = (i: number, play: boolean) => {                              // go straight to stop i
    const c = ctl.current; c.idx = Math.max(0, Math.min(tour.length - 1, i)); c.t = 0; c.fade = 0; c.playing = play; c.jumped = !play;
    c.phase = !play ? "turn" : tour[c.idx]!.orbit ? "orbit" : "move";
    if (!play && tour[c.idx]!.orbit) c.phase = "orbit";
    tweenHour(tour[c.idx]!.hour); setUi({ idx: c.idx, phase: c.phase, playing: c.playing, fade: 0 }); poke();
  };
  const play = () => { const c = ctl.current; if (c.idx < 0 || c.idx >= tour.length - 1 && c.phase === "idle") startStop(0, true); else { c.playing = true; if (c.phase === "idle") c.phase = tour[c.idx]!.orbit ? "orbit" : "move"; setUi({ idx: c.idx, phase: c.phase, playing: true, fade: c.fade }); } poke(); };
  const pause = () => { const c = ctl.current; c.playing = false; setUi({ idx: c.idx, phase: c.phase, playing: false, fade: c.fade }); poke(); };
  const next = () => startStop(Math.min(tour.length - 1, ctl.current.idx + 1), true);
  const prev = () => startStop(Math.max(0, ctl.current.idx - 1), true);
  useEffect(() => {
    window.__hotel = {
      snapshot: () => bridge.current?.snapshot() ?? "", setHour: setH, setRoofs: setRoofsOn, play, pause, next, prev, goto: (i) => startStop(i, true), jump: (i) => startStop(i, false), at: (i, t, phase = "move") => bridge.current?.at(i, t, phase), cam: (p, l, f) => bridge.current?.cam(p, l, f),
      state: () => ({ ...(bridge.current?.state() ?? {}), roofsOn, playing: ctl.current.playing, stop: ctl.current.idx, phase: ctl.current.phase, fade: ctl.current.fade }),
    };
    return () => { delete window.__hotel; };
  });
  // Save the whole tour as a video: the tour plays once in real time while the picture is recorded in the browser, then the file is downloaded.
  const [recording, setRecording] = useState(false);
  const [recDpr, setRecDpr] = useState<number | null>(null);
  const [recStatus, setRecStatus] = useState("");
  const record = async (preset: "small" | "hd" = "small") => {
    const canvas = wrapRef.current?.querySelector("canvas") as HTMLCanvasElement | null;
    if (!canvas) return;
    const ext = "mp4", outW = preset === "hd" ? 1920 : 854, outH = preset === "hd" ? 1080 : 480, bps = preset === "hd" ? 8_000_000 : 700_000, FPS = 30;
    const out = document.createElement("canvas"), g2 = out.getContext("2d")!;
    out.width = outW; out.height = outH; g2.imageSmoothingEnabled = true; g2.imageSmoothingQuality = "high";
    const paint = () => {
      g2.drawImage(canvas, 0, 0, out.width, out.height);
      const { label, fade } = overlayRef.current, h = out.height, fs = Math.max(12, Math.round(h * 0.028));
      if (fade > 0) { g2.fillStyle = `rgba(43,38,35,${fade})`; g2.fillRect(0, 0, out.width, h); }
      if (label) {
        g2.font = `500 ${fs}px Inter, "Segoe UI", "Helvetica Neue", Arial, sans-serif`; const tw = g2.measureText(label).width, padX = fs * 0.9, bh = fs * 1.8, bw = Math.min(out.width * 0.94, tw + padX * 2), x = (out.width - bw) / 2, y = h - bh - h * 0.035;
        g2.fillStyle = "rgba(43,38,35,0.78)"; g2.beginPath(); g2.roundRect(x, y, bw, bh, fs * 0.3); g2.fill();
        g2.fillStyle = "#fff"; g2.textBaseline = "middle"; g2.textAlign = "center"; g2.fillText(label, out.width / 2, y + bh / 2, bw - padX);
      }
    };
    if (typeof VideoEncoder === "undefined") { setRecStatus("This browser cannot write video frame by frame. Use Chrome or Edge on a computer."); return; }
    const codec = (await VideoEncoder.isConfigSupported({ codec: "avc1.640028", width: outW, height: outH })).supported ? "avc1.640028" : "avc1.42E028";
    const mp4 = new Mp4Writer(outW, outH, FPS);
    let encErr = "";
    const encoder = new VideoEncoder({ output: mp4.add, error: (e) => { encErr = String(e); } });
    encoder.configure({ codec, width: outW, height: outH, bitrate: bps, framerate: FPS, avc: { format: "avc" }, latencyMode: "quality", bitrateMode: "variable" } as VideoEncoderConfig);
    const frame = () => new Promise<void>((res) => requestAnimationFrame(() => res()));
    setRecording(true);
    // the 3D picture is drawn larger than the video and scaled down, for clean edges
    setRecDpr(Math.min(3, (outW * 1.3) / Math.max(1, canvas.clientWidth)));
    for (let k = 0; k < 10; k++) await frame();
    // warm-up: show every place once before recording, so nothing is prepared for the first time while the camera is rolling (that made the picture freeze)
    setRecStatus("Getting the model ready for recording.");
    for (let i = 0; i < tour.length; i++) { bridge.current?.at(i, 0.5, tour[i]!.orbit ? "orbit" : "move"); await frame(); await frame(); await new Promise((r) => window.setTimeout(r, 200)); }
    // frame by frame: the tour moves by exactly 1/30 s for each picture, whatever time the computer needs to draw it, so the motion in the video is even
    setRecStatus("Recording the whole tour, frame by frame. Keep this tab open until it says it is saved.");
    REC.on = true; REC.dt = 1 / FPS; REC.pending = 0;
    startStop(0, true);
    let n = 0;
    const t0 = Date.now();
    const put = async () => {                                                  // encode the current picture as frame n, at exactly n / FPS seconds
      paint();
      const vf = new VideoFrame(out, { timestamp: Math.round((n * 1e6) / FPS), duration: Math.round(1e6 / FPS) });
      encoder.encode(vf, { keyFrame: n % (FPS * 2) === 0 }); vf.close(); n++;
      while (encoder.encodeQueueSize > 4) await new Promise((r) => window.setTimeout(r, 2));
    };
    for (;;) {
      const c = ctl.current; if ((c.idx >= tour.length - 1 && c.phase === "idle" && !c.playing) || Date.now() - t0 > 120 * 60 * 1000 || encErr || n >= ((window as unknown as { __recMaxFrames?: number }).__recMaxFrames ?? Infinity)) break;
      REC.pending = 1; bridge.current?.invalidate(); await frame();
      while (REC.pending > 0) await frame();                                   // wait until the scene has moved on and drawn
      await put();
    }
    for (let k = 0; k < FPS; k++) await put();                                   // one second on the last picture
    REC.on = false; setRecDpr(null);
    await encoder.flush(); encoder.close();
    if (encErr) { setRecording(false); setRecStatus(`The video could not be written: ${encErr}`); return; }
    const blob = mp4.finish();
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = `earthworks-campus-tour-${preset}.${ext}`;
    document.body.appendChild(a); a.click(); a.remove();
    window.setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
    setRecording(false); setRecStatus(`Saved a video of ${(blob.size / 1024 / 1024).toFixed(0)} MB (${n} frames) to your Downloads folder as earthworks-campus-tour-${preset}.${ext}.`);
  };
  const shot = () => { const url = bridge.current?.snapshot(); if (!url) return; const a = document.createElement("a"); a.href = url; a.download = `earthworks-hotel-${formatSolarTime(hour).replace(":", "")}.png`; document.body.appendChild(a); a.click(); a.remove(); };
  const toggleFs = () => { const el = wrapRef.current; if (!el) return; if (document.fullscreenElement) void document.exitFullscreen(); else void el.requestFullscreen?.(); };
  const btn = "min-h-11 rounded border-2 border-charcoal px-3 py-2 text-sm font-semibold hover:bg-sand-dark focus-visible:outline-2 disabled:opacity-50";
  const on = "bg-terracotta text-white border-terracotta hover:bg-terracotta";
  if (!webgl) return <p className="rounded border-2 border-terracotta bg-white p-4" data-testid="no-webgl">This 3D view needs WebGL, which this browser does not offer.</p>;
  const active = activeId ? notes[`hotspot:${activeId}`] : null;
  const stop = ui.idx >= 0 ? tour[ui.idx] : null;
  const overlayRef = useRef({ label: "", fade: 0 });
  overlayRef.current = { label: stop ? stop.label : "", fade: ui.fade };
  const manual: "free" | "pano" = !ui.playing && stop && !stop.orbit && (ui.phase === "move" || ui.phase === "turn") ? "pano" : "free";
  const finished = ui.idx >= tour.length - 1 && ui.phase === "idle" && !ui.playing;

  return (
    <div ref={wrapRef} data-testid="hotel-viewer" data-ready={ready ? "true" : "false"} data-hour={hour.toFixed(2)} data-roofs={roofsOn ? "on" : "off"}
      data-tour-stop={stop ? stop.id : ""} data-tour-phase={ui.phase} data-tour-playing={ui.playing ? "true" : "false"} className="bg-sand">
      <div className="relative w-full overflow-hidden rounded border-2 border-charcoal" style={{ aspectRatio: fs ? undefined : "16 / 9", height: fs ? "70vh" : undefined, touchAction: "none" }}>
        <Canvas shadows="percentage" frameloop="demand" dpr={recDpr ?? [1, 1.75]} camera={{ fov: 50, near: 0.1, far: 450, position: [28, 46, 80] }} gl={{ antialias: true, toneMappingExposure: 0.95, preserveDrawingBuffer: !!props.canRecord }}>
          <Scene {...props} ctl={ctl} onUi={onUi} onHour={tweenHour} manual={manual} hour={hour} roofsOn={roofsOn} activeId={activeId} onSelect={setActiveId} onReady={() => setReady(true)} bridge={bridge} />
        </Canvas>
        {!ready && <p className="absolute inset-0 flex items-center justify-center bg-sand/90 font-semibold" data-testid="hotel-loading">Loading the 3D model</p>}
        <div className="pointer-events-none absolute inset-0 bg-charcoal" style={{ opacity: ui.fade }} data-testid="hotel-fade" />
        {stop && <p className="pointer-events-none absolute bottom-3 left-1/2 max-w-[90%] -translate-x-1/2 rounded bg-charcoal/80 px-4 py-1.5 text-center text-sm font-medium text-white" data-testid="hotel-tour-caption-bar">{props.campus ? stop.label : `${ui.idx + 1} of ${tour.length}: ${stop.label}`}</p>}
      </div>

      <section className="mt-3 rounded border-2 border-charcoal p-3" aria-label={tourTitle} data-testid="hotel-tour-panel">
        {!props.bare && <h2 className="text-lg font-semibold">{tourTitle}</h2>}
        {!props.bare && <p className="text-xs">{props.tourIntro ?? "One walk through the whole hotel: from above, along the garden, into the lobby and the kitchen, the courtyard, the balcony, the restaurant, a guest room and its bathroom, and the hotel at dusk. At each place the camera stands still and turns right round. Pause to look around yourself by dragging."}</p>}
        <div className="mt-2 flex flex-wrap items-center gap-2">
          {ui.playing
            ? <button type="button" data-testid="hotel-tour-pause" className={`${btn} ${on}`} onClick={pause}>Pause</button>
            : <button type="button" data-testid="hotel-tour-play" className={btn} onClick={play}>{finished ? "Play the tour again" : ui.idx >= 0 ? "Continue the tour" : props.campus ? "Play the tour" : "Play the hotel tour"}</button>}
          <button type="button" data-testid="hotel-tour-prev" className={btn} onClick={prev} disabled={ui.idx <= 0}>Previous place</button>
          <button type="button" data-testid="hotel-tour-next" className={btn} onClick={next} disabled={ui.idx >= tour.length - 1}>Next place</button>
        </div>
        <ol className="mt-2 flex flex-wrap gap-1" data-testid="hotel-tour-stops">
          {tour.map((t, i) => (
            <li key={t.id}><button type="button" data-testid={`hotel-stop-${t.id}`} aria-current={ui.idx === i ? "step" : undefined} className={`rounded border px-2 py-1 text-xs font-semibold hover:bg-sand-dark ${ui.idx === i ? "border-terracotta bg-terracotta text-white" : "border-charcoal"}`} onClick={() => startStop(i, true)}>{!props.campus && <span className="mr-1 font-bold">{i + 1}</span>}{t.label}</button></li>
          ))}
        </ol>
        {!props.bare && <div className="mt-2 rounded bg-white/70 p-3" data-testid="hotel-tour-caption" aria-live="polite">
          {stop ? (<><h3 className="text-base font-semibold" data-testid="hotel-tour-title">{stop.label}</h3><p className="mt-1 text-sm" data-testid="hotel-tour-text">{stop.caption}</p><p className="mt-2 text-xs font-semibold">Design choice in this illustration. It makes no technical claim, so it has no source.</p></>) : <p className="text-sm" data-testid="hotel-tour-hint">Press play to be walked through the hotel, or turn the model yourself with the mouse or one finger.</p>}
        </div>}
      </section>

      <div className="mt-3 rounded border-2 border-charcoal p-3">
        <label htmlFor="hotel-sun" className="block text-sm font-semibold">Sun: <span data-testid="hotel-sun-time">{formatSolarTime(hour)}</span> local solar time, {sunCfg.day_label}</label>
        <input id="hotel-sun" data-testid="hotel-sun-slider" type="range" min={5} max={20} step={0.25} value={hour} onChange={(e) => { cancelAnimationFrame(tween.current); setH(parseFloat(e.target.value)); }} className="mt-1 w-full" aria-valuetext={`${formatSolarTime(hour)} local solar time`} />
        {!props.bare && <p className="text-xs">Sun height {sun.altitudeDeg.toFixed(0)} degrees above the horizon, {sun.altitudeDeg > 0 ? "direction" : "below the horizon, was"} {sun.azimuthDeg.toFixed(0)} degrees from north. Shadows follow the sun for Mogadishu. Position source: {sunSource.label}, {sunSource.section}.</p>}
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" data-testid="hotel-roof-toggle" aria-pressed={!roofsOn} className={`${btn} ${!roofsOn ? on : ""}`} onClick={() => setRoofsOn((r) => !r)}>{roofsOn ? "Lift off the roofs" : "Put the roofs back"}</button>
        <button type="button" data-testid="hotel-fullscreen" className={btn} onClick={toggleFs}>{fs ? "Exit full screen" : "Full screen"}</button>
        <button type="button" data-testid="hotel-screenshot" className={btn} onClick={shot}>Save a PNG</button>
        {props.canRecord && <button type="button" data-testid="hotel-record" className={btn} onClick={() => void record("small")} disabled={recording}>{recording ? `Recording: ${stop?.label ?? "starting"}` : "Save the whole tour as a small video (MP4, for WhatsApp)"}</button>}
        {props.canRecord && !recording && <button type="button" data-testid="hotel-record-hd" className={btn} onClick={() => void record("hd")}>Save it in high quality (MP4, large file)</button>}
      </div>
      {props.canRecord && (recStatus || !props.bare) && <p className="mt-2 text-xs" data-testid="hotel-record-status" aria-live="polite">{recStatus || "The video is recorded on your own computer while the tour plays once, in real time, so it takes as long as the tour. It is saved as a small MP4 file."}</p>}
      {!props.bare && <div className="mt-4 grid gap-4 md:grid-cols-2">
        <section aria-label="Hotspots">
          <h2 className="mb-2 text-lg font-semibold">Hotspots</h2>
          <ol className="space-y-1" data-testid="hotel-note-list">
            {hotspots.map((h, i) => (
              <li key={h.id}><button type="button" data-testid="hotel-note-button" data-note={h.id} className={`w-full rounded border border-charcoal px-3 py-2 text-left text-sm hover:bg-sand-dark ${activeId === h.id ? "bg-white font-semibold" : ""}`} onClick={() => setActiveId(h.id)}>{!props.campus && <span className="mr-2 font-bold text-terracotta">{i + 1}</span>}{h.title}</button></li>
            ))}
          </ol>
        </section>
        <section aria-label="Note" aria-live="polite" data-testid="hotel-note-panel" className="rounded border-2 border-charcoal p-3">
          {active ? (
            <>
              <h2 className="text-lg font-semibold" data-testid="hotel-note-title">{active.title}</h2>
              <p className="mt-1 text-sm" data-testid="hotel-note-text">{active.note}</p>
              <p className="mt-2 text-xs font-semibold" data-testid="hotel-note-design">Design choice in this illustration. It makes no technical claim, so it has no source.</p>
            </>
          ) : <p className="text-sm">Select a numbered point in the model, or a name in the list, to read a short note.</p>}
        </section>
      </div>}
    </div>
  );
}
