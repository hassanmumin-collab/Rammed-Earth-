// Shared "rammed_earth_exterior" material (spec 6.6). One material family for all models.
// The texture data is made by earthData.ts (in a worker where possible); this file turns it into three.js textures.
import * as THREE from "three";
import type { Palette } from "../../lib/model-schema";
import { TEXTURE_SIZES, generateEarthData, type EarthData } from "./earthData";

export { TEXTURE_SIZES };

export interface EarthTextures { map: THREE.DataTexture; normalMap: THREE.DataTexture; roughnessMap: THREE.DataTexture; dispose(): void }

export function texturesFromData(d: EarthData): EarthTextures {
  const make = (data: Uint8Array, srgb: boolean) => {
    const t = new THREE.DataTexture(data, d.size, d.size, THREE.RGBAFormat);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
    t.anisotropy = 8;
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.needsUpdate = true;
    return t;
  };
  const map = make(d.colour, true), normalMap = make(d.normal, false), roughnessMap = make(d.rough, false);
  return { map, normalMap, roughnessMap, dispose: () => { map.dispose(); normalMap.dispose(); roughnessMap.dispose(); } };
}

/** Same-thread fallback for browsers without module workers. */
export function createEarthTextures(p: Palette, size: number = TEXTURE_SIZES.full, seed = 1207): EarthTextures {
  return texturesFromData(generateEarthData(p, size, seed));
}

/** Standard material that applies the maps and the light weathering (darker at the base and just below the eaves). */
export function createEarthMaterial(tex: EarthTextures, p: Palette, shade: string, eaveY: number, baseY = 0): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ map: tex.map, normalMap: tex.normalMap, roughnessMap: tex.roughnessMap, roughness: 1, metalness: 0, color: new THREE.Color(shade) });
  mat.normalScale.set(0.9, 0.9);
  const a = p.ageing;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uEaveY = { value: eaveY };
    shader.uniforms.uBaseY = { value: baseY };
    shader.uniforms.uBaseDark = { value: a.base_darkening };
    shader.uniforms.uBaseH = { value: a.base_height_m };
    shader.uniforms.uEaveDark = { value: a.below_eaves_darkening };
    shader.uniforms.uEaveH = { value: a.below_eaves_height_m };
    shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nvarying float vWorldY;").replace("#include <project_vertex>", "#include <project_vertex>\nvWorldY = (modelMatrix * vec4(transformed, 1.0)).y;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying float vWorldY;\nuniform float uEaveY;\nuniform float uBaseY;\nuniform float uBaseDark;\nuniform float uBaseH;\nuniform float uEaveDark;\nuniform float uEaveH;")
      .replace("#include <color_fragment>", `#include <color_fragment>
      float baseF = 1.0 - uBaseDark * (1.0 - smoothstep(uBaseY, uBaseY + uBaseH, vWorldY));
      float eaveF = 1.0 - uEaveDark * smoothstep(uEaveY - uEaveH, uEaveY - 0.05, vWorldY) * (1.0 - step(uEaveY, vWorldY));
      diffuseColor.rgb *= baseF * eaveF;`);
  };
  mat.customProgramCacheKey = () => `earth-${shade}-${eaveY}-${baseY}`;
  return mat;
}

/**
 * Planar texture coordinates in WORLD metres, chosen per vertex by its dominant normal axis. Geometry must already be in
 * world space. This keeps lift lines level and continuous across walls and pilasters.
 */
export function applyWorldUV(geo: THREE.BufferGeometry, tileM: number, offsetU = 0) {
  const pos = geo.attributes.position!, nor = geo.attributes.normal!;
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const nx = Math.abs(nor.getX(i)), ny = Math.abs(nor.getY(i)), nz = Math.abs(nor.getZ(i));
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    let u: number, v: number;
    if (nx >= ny && nx >= nz) { u = z; v = y; } else if (nz >= ny) { u = x; v = y; } else { u = x; v = z; }
    uv[i * 2] = (u + offsetU) / tileM; uv[i * 2 + 1] = v / tileM;
  }
  geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
}
