// Procedural surface textures for the hotel, drawn on canvases in the browser: wood grain, veined stone, woven fabric, leather, brushed steel,
// tiles, soft plaster, bark, a woven rug and framed paintings. Each comes with a bump map made from the same drawing, so light catches the grain and the weave.
import * as THREE from "three";
import { rng } from "./treeGeometry";

export interface Surface { map: THREE.CanvasTexture; bump: THREE.CanvasTexture }
type Draw = (g: CanvasRenderingContext2D, S: number, r: () => number) => void;

function canvas(S: number) { const c = document.createElement("canvas"); c.width = c.height = S; return c; }
function finish(c: HTMLCanvasElement, colour: boolean, repeat = true): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = colour ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = 8;
  return t;
}
function surface(S: number, seed: number, draw: Draw, bumpStrength = 1): Surface {
  const c = canvas(S), g = c.getContext("2d")!, r = rng(seed);
  draw(g, S, r);
  const b = canvas(S), bg = b.getContext("2d")!, img = g.getImageData(0, 0, S, S), out = bg.createImageData(S, S);
  for (let i = 0; i < img.data.length; i += 4) { const v = 128 + (img.data[i]! * 0.3 + img.data[i + 1]! * 0.59 + img.data[i + 2]! * 0.11 - 128) * bumpStrength; out.data[i] = out.data[i + 1] = out.data[i + 2] = Math.max(0, Math.min(255, v)); out.data[i + 3] = 255; }
  bg.putImageData(out, 0, 0);
  return { map: finish(c, true), bump: finish(b, false) };
}
const hsl = (h: number, s: number, l: number, a = 1) => `hsla(${h},${s}%,${l}%,${a})`;

/** Wood with long grain, growth rings and a few knots. `hue` and `light` set the species. */
export function wood(hue = 28, light = 38, seed = 1): Surface {
  return surface(512, seed, (g, S, r) => {
    g.fillStyle = hsl(hue, 42, light); g.fillRect(0, 0, S, S);
    for (let i = 0; i < 2400; i++) {                                  // long grain lines that drift a little
      const x = r() * S, w = 0.4 + r() * 1.6, dl = (r() - 0.5) * 16, ph = r() * 6, amp = 1 + r() * 4;
      g.strokeStyle = hsl(hue + (r() - 0.5) * 6, 38 + r() * 10, light + dl, 0.28 + r() * 0.3); g.lineWidth = w; g.beginPath();
      for (let y = 0; y <= S; y += 16) { const xx = x + Math.sin(y * 0.012 + ph) * amp; if (y === 0) g.moveTo(xx, y); else g.lineTo(xx, y); }
      g.stroke();
    }
    for (let k = 0; k < 3; k++) { const x = r() * S, y = r() * S; for (let q = 0; q < 6; q++) { g.strokeStyle = hsl(hue, 40, light - 14 + q * 2, 0.3); g.lineWidth = 1.2; g.beginPath(); g.ellipse(x, y, 5 + q * 4, 12 + q * 10, 0, 0, Math.PI * 2); g.stroke(); } }
  }, 0.8);
}
/** Veined stone: pale cloudy body with a few fine dark veins. */
export function marble(base = 92, seed = 2, vein = 35): Surface {
  return surface(512, seed, (g, S, r) => {
    g.fillStyle = hsl(36, 14, base); g.fillRect(0, 0, S, S);
    for (let i = 0; i < 90; i++) { g.fillStyle = hsl(36, 12, base + (r() - 0.5) * 8, 0.12); g.beginPath(); g.arc(r() * S, r() * S, 20 + r() * 80, 0, Math.PI * 2); g.fill(); }
    for (let v = 0; v < 7; v++) {
      let x = r() * S, y = r() * S, a = r() * Math.PI * 2;
      for (const [w, al] of [[6, 0.05], [3, 0.1], [1.2, 0.35]] as const) { g.strokeStyle = hsl(30, 10, vein, al); g.lineWidth = w; g.beginPath(); let px = x, py = y, pa = a; g.moveTo(px, py); const rr = rng(v * 17 + 3); for (let s = 0; s < 40; s++) { pa += (rr() - 0.5) * 0.7; px += Math.cos(pa) * 14; py += Math.sin(pa) * 14; g.lineTo(px, py); } g.stroke(); }
    }
  }, 0.25);
}
/** Woven cloth: a fine over-under weave with slubs. */
export function fabric(hue = 38, sat = 20, light = 80, seed = 3, coarse = 4): Surface {
  return surface(512, seed, (g, S, r) => {
    g.fillStyle = hsl(hue, sat, light); g.fillRect(0, 0, S, S);
    for (let y = 0; y < S; y += coarse) for (let x = 0; x < S; x += coarse) {
      const over = ((x / coarse + y / coarse) & 1) === 0; g.fillStyle = hsl(hue, sat, light + (over ? 3 : -4) + (r() - 0.5) * 4, 0.9);
      if (over) g.fillRect(x, y + 0.5, coarse - 0.5, coarse - 1); else g.fillRect(x + 0.5, y, coarse - 1, coarse - 0.5);
    }
    for (let i = 0; i < 160; i++) { g.strokeStyle = hsl(hue, sat, light + (r() - 0.5) * 14, 0.35); g.lineWidth = 1; g.beginPath(); const y = r() * S; g.moveTo(0, y); g.lineTo(S, y + (r() - 0.5) * 3); g.stroke(); }
  }, 1.2);
}
/** Pebbled leather. */
export function leather(hue = 24, sat = 42, light = 34, seed = 4): Surface {
  return surface(512, seed, (g, S, r) => {
    g.fillStyle = hsl(hue, sat, light); g.fillRect(0, 0, S, S);
    for (let i = 0; i < 9000; i++) { const x = r() * S, y = r() * S, rr = 1.5 + r() * 2.4; g.fillStyle = hsl(hue, sat, light + (r() < 0.5 ? -9 : 7), 0.35); g.beginPath(); g.arc(x, y, rr, 0, Math.PI * 2); g.fill(); }
    for (let i = 0; i < 500; i++) { g.strokeStyle = hsl(hue, sat, light - 14, 0.2); g.lineWidth = 0.8; g.beginPath(); const x = r() * S, y = r() * S; g.moveTo(x, y); g.lineTo(x + (r() - 0.5) * 24, y + (r() - 0.5) * 24); g.stroke(); }
  }, 0.9);
}
/** Brushed stainless steel: fine horizontal lines and a soft sheen. */
export function steel(seed = 5): Surface {
  return surface(512, seed, (g, S, r) => {
    const grd = g.createLinearGradient(0, 0, 0, S); grd.addColorStop(0, "#d4d9dc"); grd.addColorStop(0.5, "#b9bfc3"); grd.addColorStop(1, "#cfd4d7"); g.fillStyle = grd; g.fillRect(0, 0, S, S);
    for (let i = 0; i < 3500; i++) { const y = r() * S; const v = r() < 0.5 ? 255 : 90; g.strokeStyle = `rgba(${v},${v},${v + 4},${0.04 + r() * 0.08})`; g.lineWidth = 0.6 + r() * 0.8; g.beginPath(); g.moveTo(r() * S * 0.3, y); g.lineTo(S * (0.5 + r() * 0.5), y); g.stroke(); }
  }, 0.5);
}
/** White glazed wall tiles, laid in a running bond. */
export function subwayTile(seed = 6): Surface {
  return surface(512, seed, (g, S, r) => {
    g.fillStyle = "#b9b6ae"; g.fillRect(0, 0, S, S);
    const tw = 128, th = 64;
    for (let row = 0; row < S / th; row++) for (let col = -1; col < S / tw + 1; col++) {
      const x = col * tw + (row & 1 ? tw / 2 : 0), y = row * th, v = 238 + (r() - 0.5) * 8;
      const grd = g.createLinearGradient(x, y, x, y + th); grd.addColorStop(0, `rgb(${v + 5},${v + 5},${v + 3})`); grd.addColorStop(1, `rgb(${v - 8},${v - 8},${v - 10})`);
      g.fillStyle = grd; g.fillRect(x + 2, y + 2, tw - 4, th - 4);
    }
  }, 1.4);
}
/** Dark stone floor tiles with narrow joints. */
export function floorTile(seed = 7): Surface {
  return surface(512, seed, (g, S, r) => {
    g.fillStyle = "#26231f"; g.fillRect(0, 0, S, S);
    for (let y = 0; y < 2; y++) for (let x = 0; x < 2; x++) { const v = 52 + (r() - 0.5) * 10; g.fillStyle = `rgb(${v},${v - 2},${v - 5})`; g.fillRect(x * 256 + 3, y * 256 + 3, 250, 250); for (let k = 0; k < 120; k++) { g.fillStyle = `rgba(255,255,255,${r() * 0.05})`; g.fillRect(x * 256 + 3 + r() * 246, y * 256 + 3 + r() * 246, 2 + r() * 8, 1.5); } }
  }, 1);
}
/** Soft hand-troweled plaster. */
export function plaster(hue = 36, sat = 35, light = 86, seed = 8): Surface {
  return surface(512, seed, (g, S, r) => {
    g.fillStyle = hsl(hue, sat, light); g.fillRect(0, 0, S, S);
    for (let i = 0; i < 260; i++) { const x = r() * S, y = r() * S, rr = 20 + r() * 90, grd = g.createRadialGradient(x, y, 0, x, y, rr); const l = light + (r() - 0.5) * 7; grd.addColorStop(0, hsl(hue, sat, l, 0.22)); grd.addColorStop(1, hsl(hue, sat, l, 0)); g.fillStyle = grd; g.fillRect(x - rr, y - rr, rr * 2, rr * 2); }
    for (let i = 0; i < 700; i++) { g.fillStyle = hsl(hue, sat, light + (r() - 0.5) * 12, 0.3); g.fillRect(r() * S, r() * S, 1 + r() * 2, 1 + r() * 2); }
  }, 0.5);
}
/** Rough bark with vertical fissures. */
export function bark(hue = 28, light = 24, seed = 9): Surface {
  return surface(512, seed, (g, S, r) => {
    g.fillStyle = hsl(hue, 28, light); g.fillRect(0, 0, S, S);
    for (let i = 0; i < 260; i++) {
      const x = r() * S, w = 2 + r() * 7; g.strokeStyle = hsl(hue, 25, light - 9 - r() * 6, 0.55); g.lineWidth = w; g.beginPath(); let xx = x; g.moveTo(xx, 0);
      for (let y = 0; y <= S; y += 24) { xx += (r() - 0.5) * 6; g.lineTo(xx, y); } g.stroke();
      g.strokeStyle = hsl(hue, 22, light + 8 + r() * 6, 0.35); g.lineWidth = 1.5; g.beginPath(); xx = x + w; g.moveTo(xx, 0); for (let y = 0; y <= S; y += 24) { xx += (r() - 0.5) * 5; g.lineTo(xx, y); } g.stroke();
    }
  }, 1.4);
}
/** Palm trunk: pale grey-brown with horizontal leaf-scar rings. */
export function palmBark(seed = 10): Surface {
  return surface(512, seed, (g, S, r) => {
    g.fillStyle = hsl(32, 18, 38); g.fillRect(0, 0, S, S);
    for (let y = 0; y < S; y += 26) { g.fillStyle = hsl(30, 22, 26, 0.7); g.fillRect(0, y, S, 5 + r() * 3); for (let k = 0; k < 40; k++) { g.fillStyle = hsl(34, 16, 46, 0.4); g.fillRect(r() * S, y + 4 + r() * 18, 2 + r() * 5, 1.5); } }
  }, 1.3);
}
/** A woven rug with a border and a repeating motif. */
export function rugPattern(seed = 11): Surface {
  return surface(512, seed, (g, S, r) => {
    g.fillStyle = "#d9cdb4"; g.fillRect(0, 0, S, S);
    g.strokeStyle = "#8a6a4a"; g.lineWidth = 14; g.strokeRect(22, 22, S - 44, S - 44); g.strokeStyle = "#b99a72"; g.lineWidth = 5; g.strokeRect(46, 46, S - 92, S - 92);
    for (let y = 80; y < S - 70; y += 54) for (let x = 80; x < S - 70; x += 54) { g.fillStyle = (x / 54 + y / 54) & 1 ? "#a88862" : "#c2a77e"; g.beginPath(); g.moveTo(x + 22, y); g.lineTo(x + 44, y + 22); g.lineTo(x + 22, y + 44); g.lineTo(x, y + 22); g.closePath(); g.fill(); }
    for (let i = 0; i < 4000; i++) { g.fillStyle = `rgba(${r() < 0.5 ? 255 : 60},${r() < 0.5 ? 255 : 50},${r() < 0.5 ? 255 : 40},0.05)`; g.fillRect(r() * S, r() * S, 2, 2); }
  }, 0.8);
}

/** A framed painting's canvas: three kinds, each different by seed. Not a photograph of anything; abstract and landscape studies in earth colours. */
export function painting(kind: "landscape" | "abstract" | "botanical", seed: number): THREE.CanvasTexture {
  const W = 768, H = 512, c = document.createElement("canvas"); c.width = W; c.height = H;
  const g = c.getContext("2d")!, r = rng(seed);
  const stroke = (x: number, y: number, len: number, w: number, col: string, ang: number) => { g.strokeStyle = col; g.lineWidth = w; g.lineCap = "round"; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len); g.stroke(); };
  if (kind === "landscape") {
    const sky = g.createLinearGradient(0, 0, 0, H * 0.62); sky.addColorStop(0, "#e9b982"); sky.addColorStop(0.55, "#f3dcb0"); sky.addColorStop(1, "#f8ecd2"); g.fillStyle = sky; g.fillRect(0, 0, W, H);
    g.fillStyle = "rgba(255,248,225,0.9)"; g.beginPath(); g.arc(W * 0.7, H * 0.36, 46, 0, Math.PI * 2); g.fill();
    for (const [y, col] of [[0.55, "#b98a5e"], [0.63, "#9a6c46"], [0.74, "#74502f"], [0.86, "#503622"]] as const) {
      g.fillStyle = col; g.beginPath(); g.moveTo(0, H); g.lineTo(0, H * y); for (let x = 0; x <= W; x += 24) g.lineTo(x, H * y + Math.sin(x * 0.012 + y * 20) * 26 + (r() - 0.5) * 7); g.lineTo(W, H); g.closePath(); g.fill();
    }
    for (let i = 0; i < 700; i++) stroke(r() * W, r() * H, 8 + r() * 26, 2 + r() * 4, `rgba(${200 + r() * 50},${150 + r() * 60},${90 + r() * 50},${0.06 + r() * 0.1})`, (r() - 0.5) * 0.6);
  } else if (kind === "abstract") {
    g.fillStyle = "#efe4cf"; g.fillRect(0, 0, W, H);
    const cols = ["#a8472a", "#c9a26b", "#4d5f4a", "#2f4350", "#d8b98a", "#7d5a38"];
    for (let i = 0; i < 7; i++) { g.fillStyle = cols[Math.floor(r() * cols.length)]!; const w = 120 + r() * 300, h = 80 + r() * 220, x = r() * (W - w), y = r() * (H - h); g.globalAlpha = 0.55 + r() * 0.4; g.fillRect(x, y, w, h); }
    g.globalAlpha = 1;
    for (let i = 0; i < 260; i++) stroke(r() * W, r() * H, 20 + r() * 90, 3 + r() * 9, `rgba(${r() < 0.5 ? 30 : 250},${r() < 0.5 ? 30 : 240},${r() < 0.5 ? 40 : 220},${0.05 + r() * 0.12})`, r() * 6.28);
    g.strokeStyle = "#2b2623"; g.lineWidth = 3; g.beginPath(); g.arc(W * (0.3 + r() * 0.4), H * (0.3 + r() * 0.4), 60 + r() * 50, 0, Math.PI * 2); g.stroke();
  } else {
    g.fillStyle = "#e8dcc2"; g.fillRect(0, 0, W, H);
    for (let i = 0; i < 9; i++) {
      const x = 80 + r() * (W - 160), base = H - 40, hgt = 200 + r() * 200; g.strokeStyle = "#5a6b3c"; g.lineWidth = 4; g.beginPath(); g.moveTo(x, base); g.quadraticCurveTo(x + (r() - 0.5) * 80, base - hgt / 2, x + (r() - 0.5) * 120, base - hgt); g.stroke();
      for (let k = 0; k < 9; k++) { const t = k / 9, px = x + (r() - 0.5) * 60 * t, py = base - hgt * t; g.fillStyle = ["#6b8a46", "#4f7238", "#86a35a", "#a8b87a"][Math.floor(r() * 4)]!; g.beginPath(); g.ellipse(px + (k & 1 ? 26 : -26), py, 34, 11, (k & 1 ? -0.5 : 0.5), 0, Math.PI * 2); g.fill(); }
    }
  }
  const grain = g.getImageData(0, 0, W, H);
  for (let i = 0; i < grain.data.length; i += 4) { const n = (r() - 0.5) * 12; grain.data[i]! += n; grain.data[i + 1]! += n; grain.data[i + 2]! += n; }   // a little canvas grain
  g.putImageData(grain, 0, 0);
  return finish(c, true, false);
}
