// Texture data comes from a Web Worker. This module owns the worker and caches results, so the start card can begin
// the work while the visitor is still reading it, and the viewer picks the finished result up when it starts.
import { generateEarthData, type EarthData } from "./earthData";
import type { Palette } from "../../lib/model-schema";

const cache = new Map<number, Promise<EarthData>>();
const waiting = new Map<number, (d: EarthData) => void>();
let worker: Worker | null | undefined;

function getWorker(): Worker | null {
  if (worker !== undefined) return worker;
  try {
    const w = new Worker(new URL("./earthWorker.ts", import.meta.url), { type: "module" });
    w.onmessage = (e: MessageEvent<{ id: number; data: EarthData }>) => { waiting.get(e.data.id)?.(e.data.data); waiting.delete(e.data.id); };
    w.onerror = () => { w.terminate(); worker = null; };
    worker = w;
  } catch { worker = null; }
  return worker;
}

/** Texture data of the given size. The same request is only ever computed once. */
export function requestEarthData(palette: Palette, size: number): Promise<EarthData> {
  const hit = cache.get(size);
  if (hit) return hit;
  const p = new Promise<EarthData>((resolve) => {
    const w = getWorker();
    if (!w) { setTimeout(() => resolve(generateEarthData(palette, size)), 0); return; }
    waiting.set(size, resolve);
    w.postMessage({ id: size, palette, size });
  });
  cache.set(size, p);
  return p;
}
