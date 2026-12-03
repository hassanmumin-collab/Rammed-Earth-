// Web Worker: builds the rammed earth texture data off the main thread.
import { generateEarthData } from "./earthData";
import type { Palette } from "../../lib/model-schema";

self.onmessage = (e: MessageEvent<{ id: number; palette: Palette; size: number }>) => {
  const { id, palette, size } = e.data;
  const d = generateEarthData(palette, size);
  (self as unknown as Worker).postMessage({ id, data: d }, [d.colour.buffer, d.normal.buffer, d.rough.buffer]);
};
