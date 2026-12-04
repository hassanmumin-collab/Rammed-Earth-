import { lazy, Suspense, useEffect, useState } from "react";
import type { HotelViewerProps } from "./HotelViewer";
import { TEXTURE_SIZES } from "./earthData";
import { requestEarthData } from "./earthPreload";

// The 3D engine is a separate chunk that loads only when the viewer starts (same rule as the meeting hall).
const HotelViewer = lazy(() => import("./HotelViewer"));

function shouldAutostart(): boolean {
  const conn = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
  const wide = window.matchMedia("(min-width: 1024px)").matches;
  return wide && !conn?.saveData && (conn?.effectiveType ?? "4g") === "4g";
}

export default function HotelViewerShell(props: HotelViewerProps) {
  const [started, setStarted] = useState(false);
  useEffect(() => { if (shouldAutostart()) setStarted(true); }, []);
  useEffect(() => {
    if (started) return;
    const conn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
    if (conn?.saveData) return;
    const idle = (window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }).requestIdleCallback;
    const run = () => { void requestEarthData(props.palette, TEXTURE_SIZES.draft); };
    if (idle) idle(run, { timeout: 1500 }); else window.setTimeout(run, 300);
  }, [started, props.palette]);

  if (!started) {
    return (
      <div data-testid="hotel-start-card" className="strata flex min-h-[22rem] items-center justify-center rounded border-2 border-charcoal p-4">
        <div className="max-w-sm rounded bg-sand p-5 text-center">
          <h2 className="text-xl font-semibold">{props.startTitle ?? "3D model of the hotel"}</h2>
          <p className="mt-2 text-sm">{props.startText ?? "Take the tour, move the sun and read the notes. It downloads about 0.3 MB when you start it."}</p>
          <button type="button" data-testid="hotel-start" className="mt-4 min-h-14 w-full rounded bg-terracotta px-6 text-lg font-semibold text-white" onClick={() => setStarted(true)}>Start the 3D view</button>
        </div>
      </div>
    );
  }
  return (
    <Suspense fallback={<p className="rounded border-2 border-charcoal bg-white/40 p-4 font-semibold" data-testid="hotel-loading-shell">Loading the 3D model</p>}>
      <HotelViewer {...props} />
    </Suspense>
  );
}
