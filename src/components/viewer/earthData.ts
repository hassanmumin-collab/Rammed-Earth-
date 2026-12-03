// Procedural rammed earth texture DATA (colour, normal, roughness) as plain typed arrays.
// No three.js here, so this file can run in a Web Worker and keep the main thread free while the page loads.
import type { Palette } from "../../lib/model-schema";

/** Texture sizes in pixels. Both are under the 2048 px limit in spec 6.2. The small one is made first so the model appears quickly. */
export const TEXTURE_SIZES = { draft: 512, full: 1024 } as const;

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** Tileable value noise on a g x g lattice, bilinear with smoothstep. */
function makeNoise(rand: () => number, g: number) {
  const lat = new Float32Array(g * g);
  for (let i = 0; i < lat.length; i++) lat[i] = rand();
  return (u: number, v: number) => {
    const x = (((u % 1) + 1) % 1) * g, y = (((v % 1) + 1) % 1) * g;
    const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
    const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    const at = (i: number, j: number) => lat[((j % g) * g) + (i % g)]!;
    const a = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * sx;
    const b = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * sx;
    return a + (b - a) * sy;
  };
}

export interface EarthData { size: number; colour: Uint8Array; normal: Uint8Array; rough: Uint8Array }

export function generateEarthData(p: Palette, size: number = TEXTURE_SIZES.full, seed = 1207): EarthData {
  const SIZE = size;
  const rand = mulberry32(seed);
  const bands = Math.max(2, Math.round(p.tile_size_m / p.lift_height_m));
  const bandPx = SIZE / bands;
  const base = new Float32Array(SIZE * SIZE * 3);
  const height = new Float32Array(SIZE * SIZE);
  const n1 = makeNoise(rand, 8), n2 = makeNoise(rand, 32), n3 = makeNoise(rand, 96);

  // One colour per band, drawn from the palette with a small lightness jitter. Periodic: the last band follows the first.
  const palette = p.band_colours.map(hexToRgb);
  const bandRgb: [number, number, number][] = [];
  for (let b = 0; b < bands; b++) {
    const c = palette[Math.floor(rand() * palette.length)]!;
    const j = 1 + (rand() - 0.5) * 2 * p.band_lightness_jitter;
    bandRgb.push([c[0] * j, c[1] * j, c[2] * j]);
  }

  for (let y = 0; y < SIZE; y++) {
    const b = Math.floor(y / bandPx);
    const inBand = (y - b * bandPx) / bandPx; // 0 at the bottom of the band's texture row, 1 at the top
    for (let x = 0; x < SIZE; x++) {
      const u = x / SIZE, v = y / SIZE;
      const [r, g, bl] = bandRgb[b]!;
      // soft tonal drift inside the band plus broad cloudiness
      const cloud = (n1(u, v) - 0.5) * 0.12 + (n2(u, v) - 0.5) * 0.08;
      const drift = (inBand - 0.5) * 0.06;
      const grain = (rand() - 0.5) * 0.1;
      const k = 1 + cloud + drift + grain;
      const i = y * SIZE + x;
      base[i * 3] = r * k; base[i * 3 + 1] = g * k; base[i * 3 + 2] = bl * k;
      height[i] = (n2(u, v) - 0.5) * 0.35 + (n3(u, v) - 0.5) * 0.25 + (rand() - 0.5) * 0.15;
    }
  }

  const wrap = (v: number) => ((v % SIZE) + SIZE) % SIZE;
  const darken = (x: number, y: number, f: number) => {
    const i = wrap(y) * SIZE + wrap(x);
    base[i * 3] *= f; base[i * 3 + 1] *= f; base[i * 3 + 2] *= f;
  };

  // Faint lift joints: a thin darker groove at each band boundary, with breaks so it does not look drawn.
  for (let b = 0; b < bands; b++) {
    const y0 = Math.round(b * bandPx);
    let on = true, run = 0;
    for (let x = 0; x < SIZE; x++) {
      if (run-- <= 0) { on = rand() > 0.18; run = 20 + Math.floor(rand() * 90); }
      if (!on) continue;
      for (let t = 0; t < 2; t++) { darken(x, y0 + t, 0.9 - 0.04 * t); height[wrap(y0 + t) * SIZE + x] -= 0.9 - 0.3 * t; }
    }
  }
  // Faint vertical formwork joint at the tile edge (repeats every tile_size_m).
  for (let y = 0; y < SIZE; y++) for (let t = -1; t <= 1; t++) { darken(t, y, 0.93); height[y * SIZE + wrap(t)] -= 0.5; }

  // Fine aggregate speckle.
  const sc = SIZE / 1024; // pixel feature sizes are defined at 1024 and scaled
  const dots = Math.floor(SIZE * SIZE * p.speckle_density);
  for (let d = 0; d < dots; d++) {
    const cx = Math.floor(rand() * SIZE), cy = Math.floor(rand() * SIZE), rr = (0.6 + rand() * 1.1) * Math.max(0.6, sc);
    const light = rand() > 0.45, f = light ? 1.12 + rand() * 0.1 : 0.82 - rand() * 0.08;
    const R = Math.ceil(rr);
    for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
      if (dx * dx + dy * dy <= rr * rr) { darken(cx + dx, cy + dy, f); height[wrap(cy + dy) * SIZE + wrap(cx + dx)] += light ? 0.5 : -0.3; }
    }
  }
  // Occasional small stones at the surface.
  for (let s = 0; s < p.stones_per_tile; s++) {
    const cx = Math.floor(rand() * SIZE), cy = Math.floor(rand() * SIZE);
    const rx = (3 + rand() * 5) * sc, ry = (2 + rand() * 3.5) * sc;
    const tone = 0.95 + rand() * 0.2, warm: [number, number, number] = [1.0, 0.97 - rand() * 0.05, 0.9 - rand() * 0.08];
    for (let dy = -Math.ceil(ry); dy <= Math.ceil(ry); dy++) for (let dx = -Math.ceil(rx); dx <= Math.ceil(rx); dx++) {
      const q = (dx * dx) / (rx * rx) + (dy * dy) / (ry * ry);
      if (q <= 1) {
        const i = wrap(cy + dy) * SIZE + wrap(cx + dx);
        base[i * 3] = Math.min(255, base[i * 3]! * tone * warm[0]);
        base[i * 3 + 1] = Math.min(255, base[i * 3 + 1]! * tone * warm[1]);
        base[i * 3 + 2] = Math.min(255, base[i * 3 + 2]! * tone * warm[2]);
        height[i] += 1.1 * (1 - q);
      }
    }
  }

  // Pack the three maps.
  const colour = new Uint8Array(SIZE * SIZE * 4), normal = new Uint8Array(SIZE * SIZE * 4), rough = new Uint8Array(SIZE * SIZE * 4);
  const strength = 2.2;
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
    const i = y * SIZE + x, o = i * 4;
    colour[o] = Math.max(0, Math.min(255, base[i * 3]!)); colour[o + 1] = Math.max(0, Math.min(255, base[i * 3 + 1]!)); colour[o + 2] = Math.max(0, Math.min(255, base[i * 3 + 2]!)); colour[o + 3] = 255;
    const dx = height[y * SIZE + wrap(x + 1)]! - height[y * SIZE + wrap(x - 1)]!;
    const dy = height[wrap(y + 1) * SIZE + x]! - height[wrap(y - 1) * SIZE + x]!;
    let nx = -dx * strength, ny = -dy * strength, nz = 1;
    const len = Math.hypot(nx, ny, nz); nx /= len; ny /= len; nz /= len;
    normal[o] = (nx * 0.5 + 0.5) * 255; normal[o + 1] = (ny * 0.5 + 0.5) * 255; normal[o + 2] = (nz * 0.5 + 0.5) * 255; normal[o + 3] = 255;
    const rg = 0.86 + (n3(x / SIZE, y / SIZE) - 0.5) * 0.2 + (rand() - 0.5) * 0.04;
    rough[o] = 255; rough[o + 1] = Math.max(0, Math.min(255, rg * 255)); rough[o + 2] = 255; rough[o + 3] = 255;
  }

  return { size: SIZE, colour, normal, rough };
}
