import { useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Html, OrbitControls } from "@react-three/drei";
import * as THREE from "three";
import type { ModelData, Palette, ResolvedNote } from "../../lib/model-schema";
import type { HaciendaLayout, HotelDims, V3 } from "../../lib/hotelLayout";
import { formatSolarTime, sunPosition } from "../../lib/sun";
import { createEarthMaterial, texturesFromData, type EarthTextures } from "./earthMaterial";
import { TEXTURE_SIZES, type EarthData } from "./earthData";
import { requestEarthData } from "./earthPreload";
import { buildHall } from "./hallGeometry";
import { buildHotel } from "./hotelGeometry";
import { leafTexture } from "./treeGeometry";

export interface HotelViewerProps {
  layout: HaciendaLayout;
  dims: HotelDims;
  hallModel: ModelData;
  palette: Palette;
  sun: ModelData["sun"];
  sunSource: { label: string; section: string };
  notes: Record<string, ResolvedNote>;
  hotspots: { id: string; title: string }[];
  views: { id: string; label: string; hour: number; inside: boolean; pano: boolean; position: V3; target: V3 }[];
  anchors: Record<string, V3>;
  roomCount: number; roomsPerFloor: number;
}

declare global {
  interface Window { __hotel?: { snapshot: () => string; setView: (id: string) => void; setHour: (h: number) => void; setRoofs: (on: boolean) => void; state: () => Record<string, unknown> } }
}
const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const smooth = (a: number, b: number, x: number) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };

type SceneProps = HotelViewerProps & { hour: number; viewId: string; roofsOn: boolean; spin: boolean; onStopSpin: () => void; activeId: string | null; onSelect: (id: string) => void; onReady: () => void; bridge: React.MutableRefObject<{ snapshot: () => string; state: () => Record<string, unknown> } | null> };

function Scene(props: SceneProps) {
  const { layout, dims, hallModel, palette, sun: sunCfg, hour, viewId, roofsOn, spin, activeId, views, anchors, hotspots, onSelect, onReady, bridge, onStopSpin } = props;
  const { gl, scene, camera } = useThree();
  const invalidate = useThree((st) => st.invalidate);
  const reg = useRef<Record<string, THREE.Object3D | null>>({});
  const setRef = (k: string) => (o: THREE.Object3D | null) => { reg.current[k] = o; };

  type Built = { tex: EarthTextures; hotel: ReturnType<typeof buildHotel>; hall: ReturnType<typeof buildHall>; mats: Record<string, any> };
  const [built, setBuilt] = useState<Built | null>(null);
  useEffect(() => {
    const hotel = buildHotel(layout, dims, palette.tile_size_m);
    const hall = buildHall(hallModel.dims, palette);
    let current: EarthTextures | null = null, mats: Record<string, any> | null = null, timer = 0, dead = false;
    const apply = (data: EarthData) => {
      if (dead) return;
      const tex = texturesFromData(data);
      if (!mats) {
        const std = (hex: string, rough = 0.85, metal = 0, side: THREE.Side = THREE.FrontSide) => new THREE.MeshStandardMaterial({ color: hex, roughness: rough, metalness: metal, side });
        const glow = (hex: string) => new THREE.MeshBasicMaterial({ color: hex });
        mats = {
          earth: createEarthMaterial(tex, palette, palette.building_shades.hotel?.multiply ?? "#ffffff", 2 * dims.floor_height_m + 0.9, 0),
          hallEarth: createEarthMaterial(tex, palette, palette.building_shades.meeting_hall?.multiply ?? "#ffffff", hall.eaveY, hall.baseY),
          plaster: std("#e4d1b0", 0.92), timber: std("#7d5a38", 0.55), timberDark: std("#4a3020", 0.6), leaf: std("#5e3f27", 0.5), tile: std("#94573f", 0.8, 0, THREE.DoubleSide),
          stone: std("#d9caa9", 0.5), deck: std("#cdb894", 0.6), tadelakt: std("#c6a982", 0.35), poolTile: std("#5fa6b1", 0.4), linen: std("#f1ebe0", 0.9), rug: std("#b79f7a", 1),
          brass: std("#c8a24a", 0.35, 0.85, THREE.DoubleSide), foliage: std("#4f7a3a", 0.9), trunk: std("#5a4129", 0.9), boundary: std("#c8a24a", 0.4, 0.6), ground: std("#cdb894", 1),
          water: new THREE.MeshStandardMaterial({ color: "#58b2c0", roughness: 0.08, metalness: 0.1, transparent: true, opacity: 0.72, emissive: new THREE.Color("#2aa6b8"), emissiveIntensity: 0 }),
          glass: new THREE.MeshStandardMaterial({ color: "#9fb8c0", roughness: 0.08, transparent: true, opacity: 0.32, emissive: new THREE.Color("#ffcf8a"), emissiveIntensity: 0, depthWrite: false }),
          glow: glow("#ffd9a0"),
          stoneDark: std("#4a443f", 0.35), steel: std("#c4cacf", 0.35, 0.5), fabric: std("#d8cdb8", 0.95), sofa: std("#9a6b47", 0.55), cushion: std("#a98466", 0.9),
          mirror: new THREE.MeshStandardMaterial({ color: "#e8eef0", roughness: 0.04, metalness: 0.15, emissive: new THREE.Color("#6d7a80"), emissiveIntensity: 0.28 }),
          tv: new THREE.MeshStandardMaterial({ color: "#0b0b0e", roughness: 0.18, metalness: 0.3, emissive: new THREE.Color("#10151c"), emissiveIntensity: 0.6 }),
          curtain: new THREE.MeshStandardMaterial({ color: "#f6f1e6", roughness: 1, transparent: true, opacity: 0.38, side: THREE.DoubleSide, depthWrite: false }),
          bark: std("#5a4129", 0.95), core: std("#2d4d22", 1),
          leaves: new THREE.MeshStandardMaterial({ map: leafTexture(), alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.9 }),
          // meeting hall
          plinth: std("#9a8366", 0.95), hallRoof: std("#6a5547", 0.6, 0.15, THREE.DoubleSide), fascia: std("#7d5a38", 0.55, 0, THREE.DoubleSide), platform: std("#cdbd9b", 0.6), trim: std("#a8977a", 0.7),
          rampStone: std("#cdbd9b", 0.65, 0, THREE.DoubleSide), carpet: std("#9b1c1c", 0.95, 0, THREE.DoubleSide), tier: std("#cbb995", 0.7), stageM: std("#8a6642", 0.45),
        };
        current = tex;
        setBuilt({ tex, hotel, hall, mats });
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

  // Camera views, animated.
  const view = views.find((v) => v.id === viewId) ?? views[0]!;
  // A 360 view stands still and turns on the spot: the camera orbits a target a hair in front of it.
  const aim = (v: typeof view) => { const p = new THREE.Vector3(...v.position), t = new THREE.Vector3(...v.target); return { pos: p, tgt: v.pano ? p.clone().add(t.sub(p).normalize().multiplyScalar(0.03)) : t }; };
  const target = useRef(aim(view).tgt.clone());
  const controls = useRef<any>(null);
  const goal = useRef({ ...aim(view), moving: true });
  const wasMounted = useRef(false);
  useEffect(() => { goal.current = { ...aim(view), moving: true }; if (wasMounted.current) invalidate(); wasMounted.current = true; }, [viewId]); // eslint-disable-line react-hooks/exhaustive-deps
  const first = useRef(true);
  const [markersOn, setMarkersOn] = useState(false);
  useFrame((st, dt) => {
    const g = goal.current;
    if (g.moving) {
      st.invalidate();
      const k = 1 - Math.pow(0.0015, dt);
      camera.position.lerp(g.pos, k); target.current.lerp(g.tgt, k);
      if (camera.position.distanceTo(g.pos) < 0.02 && target.current.distanceTo(g.tgt) < 0.02) g.moving = false;
      if (controls.current) { controls.current.target.copy(target.current); controls.current.update(); } else camera.lookAt(target.current);
    }
    if (view.pano && spin && controls.current) { controls.current.update(); st.invalidate(); }
    if (first.current && built) {
      if (controls.current) { camera.position.copy(g.pos); controls.current.target.copy(g.tgt); controls.current.update(); target.current.copy(g.tgt); }
      first.current = false; onReady(); setMarkersOn(true);
    }
  });
  useEffect(() => {
    bridge.current = {
      snapshot: () => { gl.render(scene, camera); return gl.domElement.toDataURL("image/png"); },
      state: () => ({ camera: camera.position.toArray(), parts: Object.fromEntries(Object.entries(reg.current).filter(([, o]) => o).map(([k, o]) => [k, !!o!.visible])), night, hour }),
    };
    return () => { bridge.current = null; };
  });

  const sunI = 3.4 * smooth(0, 25, alt);
  const warm = new THREE.Color("#ffd9a8").lerp(new THREE.Color("#fff4e0"), smooth(5, 35, alt));
  const maxPolar = view.inside ? Math.PI - 0.02 : Math.PI / 2 - 0.01;
  const markerStyle = (active: boolean): React.CSSProperties => ({ width: 28, height: 28, borderRadius: 14, border: "2px solid #2b2623", background: active ? "#a8472a" : "#f3e9d8", color: active ? "#fff" : "#2b2623", fontWeight: 700, fontSize: 13, cursor: "pointer", boxShadow: "0 1px 4px rgba(0,0,0,.4)" });
  const occluders = ["earth", "plaster", "tile", "hallEarth"].map((k) => ({ get current() { return reg.current[k] ?? null; } })) as unknown as React.RefObject<THREE.Object3D>[];
  const glowTint = (hex: string) => new THREE.Color(hex).multiplyScalar(0.55 + 0.45 * Math.max(night, 0.6));

  return (
    <>
      <color attach="background" args={[bg]} />
      <fog attach="fog" args={[bg, 160, 340]} />
      <hemisphereLight args={["#cfe0ea", "#b39a72", 0.45 + 1.05 * day + 0.08 * night]} />
      <ambientLight intensity={0.2 + 0.35 * day} />
      <directionalLight ref={sunRef} color={warm} intensity={sunI} castShadow shadow-mapSize={[2048, 2048]} shadow-bias={-0.0004} shadow-normalBias={0.06}
        shadow-camera-left={-55} shadow-camera-right={55} shadow-camera-top={40} shadow-camera-bottom={-40} shadow-camera-near={1} shadow-camera-far={240} />
      <directionalLight position={[-20, 25, 10]} color="#8aa0c8" intensity={0.5 * night} />
      {built?.hotel.courtLights.slice(0, 3).map((p, i) => <pointLight key={i} position={p} color="#ffcf8a" intensity={34 * Math.max(night, 0.15)} distance={16} decay={2} />)}
      {built?.hotel.roomLights.filter((_, i) => i !== 3).map((p, i) => <pointLight key={`r${i}`} position={p} color="#ffd9a0" intensity={i < 2 ? 14 : 30} distance={i < 2 ? 6 : 12} decay={2} />)}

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
          <mesh ref={setRef("tv")} geometry={h.tv} material={M.tv} />
          <mesh ref={setRef("curtain")} geometry={h.curtain} material={M.curtain} renderOrder={3} />
          <mesh ref={setRef("bark")} geometry={h.bark} material={M.bark} castShadow receiveShadow />
          <mesh ref={setRef("leaves")} geometry={h.leaves} material={M.leaves} castShadow receiveShadow />
          <mesh ref={setRef("core")} geometry={h.core} material={M.core} castShadow receiveShadow />
          <mesh ref={setRef("trunk")} geometry={h.trunk} material={M.trunk} castShadow />
          <mesh ref={setRef("glow")} geometry={h.glow} material={M.glow} />
          <mesh ref={setRef("boundary")} geometry={h.boundary} material={M.boundary} />
        </group>
        <group position={[layout.hall.cx, 0, layout.hall.cz]}>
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
        {markersOn && hotspots.map((hs, i) => anchors[hs.id] && (
          <Html key={hs.id} position={anchors[hs.id]!} center zIndexRange={[20, 0]} occlude={occluders}>
            <button type="button" data-testid="hotel-hotspot-marker" data-hotspot={hs.id} aria-label={`Hotspot ${i + 1}: ${hs.title}`} style={markerStyle(activeId === hs.id)} onClick={() => onSelect(hs.id)}>{i + 1}</button>
          </Html>
        ))}
      </>
      ); })()}
      <OrbitControls ref={controls} makeDefault enableDamping dampingFactor={0.08} minDistance={view.pano ? 0.005 : 0.3} maxDistance={view.pano ? 0.08 : 150} enableZoom={!view.pano} enablePan={!view.pano}
        rotateSpeed={view.pano ? -0.45 : 1} autoRotate={view.pano && spin} autoRotateSpeed={1.6} minPolarAngle={view.pano ? 0.05 : 0} maxPolarAngle={view.pano ? Math.PI - 0.05 : maxPolar}
        onStart={() => { goal.current.moving = false; onStopSpin(); }} />
    </>
  );
}

export default function HotelViewer(props: HotelViewerProps) {
  const { views, notes, hotspots, sun: sunCfg, sunSource } = props;
  const wrapRef = useRef<HTMLDivElement>(null);
  const [viewId, setViewId] = useState(views[0]!.id);
  const [hour, setHour] = useState(views[0]!.hour);
  const [roofsOn, setRoofsOn] = useState(true);
  const [spin, setSpin] = useState(true);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [webgl, setWebgl] = useState(true);
  const [fs, setFs] = useState(false);
  const bridge = useRef<{ snapshot: () => string; state: () => Record<string, unknown> } | null>(null);
  const sun = useMemo(() => sunPosition(sunCfg.latitude_deg, sunCfg.day_of_year, hour), [sunCfg, hour]);

  useEffect(() => {
    const c = document.createElement("canvas");
    if (!(c.getContext("webgl2") || c.getContext("webgl"))) setWebgl(false);
    const onFs = () => setFs(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", onFs);
    return () => document.removeEventListener("fullscreenchange", onFs);
  }, []);
  const choose = (id: string) => { const v = views.find((x) => x.id === id)!; setViewId(id); setHour(v.hour); setSpin(true); };
  useEffect(() => {
    window.__hotel = {
      snapshot: () => bridge.current?.snapshot() ?? "", setView: choose, setHour, setRoofs: setRoofsOn,
      state: () => ({ ...(bridge.current?.state() ?? {}), view: viewId, roofsOn, spin }),
    };
    return () => { delete window.__hotel; };
  });
  const shot = () => { const url = bridge.current?.snapshot(); if (!url) return; const a = document.createElement("a"); a.href = url; a.download = `earthworks-hotel-${viewId}-${formatSolarTime(hour).replace(":", "")}.png`; document.body.appendChild(a); a.click(); a.remove(); };
  const toggleFs = () => { const el = wrapRef.current; if (!el) return; if (document.fullscreenElement) void document.exitFullscreen(); else void el.requestFullscreen?.(); };
  const btn = "min-h-11 rounded border-2 border-charcoal px-3 py-2 text-sm font-semibold hover:bg-sand-dark focus-visible:outline-2 disabled:opacity-50";
  const on = "bg-terracotta text-white border-terracotta hover:bg-terracotta";
  if (!webgl) return <p className="rounded border-2 border-terracotta bg-white p-4" data-testid="no-webgl">This 3D view needs WebGL, which this browser does not offer.</p>;
  const active = activeId ? notes[`hotspot:${activeId}`] : null;

  return (
    <div ref={wrapRef} data-testid="hotel-viewer" data-ready={ready ? "true" : "false"} data-preset={viewId} data-hour={hour} data-roofs={roofsOn ? "on" : "off"} data-pano={views.find((v) => v.id === viewId)?.pano ? "true" : "false"} data-spin={spin ? "true" : "false"} className="bg-sand">
      <div className="relative w-full overflow-hidden rounded border-2 border-charcoal" style={{ aspectRatio: fs ? undefined : "16 / 9", height: fs ? "70vh" : undefined, touchAction: "none" }}>
        <Canvas shadows="percentage" frameloop="demand" dpr={[1, 1.75]} camera={{ fov: 50, near: 0.1, far: 500, position: [-22, 36, 62] }} gl={{ antialias: true, toneMappingExposure: 1.35 }}>
          <Scene {...props} hour={hour} viewId={viewId} roofsOn={roofsOn} spin={spin} onStopSpin={() => setSpin(false)} activeId={activeId} onSelect={setActiveId} onReady={() => setReady(true)} bridge={bridge} />
        </Canvas>
        {!ready && <p className="absolute inset-0 flex items-center justify-center bg-sand/90 font-semibold" data-testid="hotel-loading">Loading the 3D model</p>}
        <p className="pointer-events-none absolute left-2 top-2 rounded bg-white/85 px-2 py-1 text-xs font-semibold">Concept visual. Not a construction design.</p>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2" role="group" aria-label="Camera views">
        {views.map((v) => <button key={v.id} type="button" data-testid={`hotel-preset-${v.id}`} aria-pressed={viewId === v.id} className={`${btn} ${viewId === v.id ? on : ""}`} onClick={() => choose(v.id)}>{v.label}</button>)}
      </div>
      <div className="mt-3 rounded border-2 border-charcoal p-3">
        <label htmlFor="hotel-sun" className="block text-sm font-semibold">Sun: <span data-testid="hotel-sun-time">{formatSolarTime(hour)}</span> local solar time, {sunCfg.day_label}</label>
        <input id="hotel-sun" data-testid="hotel-sun-slider" type="range" min={5} max={20} step={0.25} value={hour} onChange={(e) => setHour(parseFloat(e.target.value))} className="mt-1 w-full" aria-valuetext={`${formatSolarTime(hour)} local solar time`} />
        <p className="text-xs">Sun height {sun.altitudeDeg.toFixed(0)} degrees above the horizon, {sun.altitudeDeg > 0 ? "direction" : "below the horizon, was"} {sun.azimuthDeg.toFixed(0)} degrees from north. Shadows follow the sun for Mogadishu. Position source: {sunSource.label}, {sunSource.section}.</p>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" data-testid="hotel-roof-toggle" aria-pressed={!roofsOn} className={`${btn} ${!roofsOn ? on : ""}`} onClick={() => setRoofsOn((r) => !r)}>{roofsOn ? "Lift off the roofs" : "Put the roofs back"}</button>
        {views.find((v) => v.id === viewId)?.pano && <button type="button" data-testid="hotel-spin" aria-pressed={spin} className={`${btn} ${spin ? on : ""}`} onClick={() => setSpin((x) => !x)}>{spin ? "Stop turning" : "Turn 360° by itself"}</button>}
        <button type="button" data-testid="hotel-fullscreen" className={btn} onClick={toggleFs}>{fs ? "Exit full screen" : "Full screen"}</button>
        <button type="button" data-testid="hotel-screenshot" className={btn} onClick={shot}>Save a PNG</button>
      </div>
      <div className="mt-4 grid gap-4 md:grid-cols-2">
        <section aria-label="Hotspots">
          <h2 className="mb-2 text-lg font-semibold">Hotspots</h2>
          <ol className="space-y-1" data-testid="hotel-note-list">
            {hotspots.map((h, i) => (
              <li key={h.id}><button type="button" data-testid="hotel-note-button" data-note={h.id} className={`w-full rounded border border-charcoal px-3 py-2 text-left text-sm hover:bg-sand-dark ${activeId === h.id ? "bg-white font-semibold" : ""}`} onClick={() => setActiveId(h.id)}><span className="mr-2 font-bold text-terracotta">{i + 1}</span>{h.title}</button></li>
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
      </div>
    </div>
  );
}
