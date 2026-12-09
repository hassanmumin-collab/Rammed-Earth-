// Prints the numbers of the layout (metres) for checking the model: node scripts/_layout.mjs
import { createServer } from "file:///C:/dev/earthworks/node_modules/.pnpm/vite@8.4.0_@types+node@26.6.11_jiti@2.7.0_yaml@2.9.1/node_modules/vite/dist/node/index.js";
const s = await createServer({ server: { middlewareMode: true }, appType: "custom", logLevel: "silent" });
const { campusScene } = await s.ssrLoadModule("/src/lib/campusScene.ts");
const { showcaseRoom } = await s.ssrLoadModule("/src/lib/hotelLayout.ts");
const S = campusScene(), H = S.H, r = (o) => o && Object.fromEntries(Object.entries(o).map(([k, v]) => [k, typeof v === "number" ? +v.toFixed(2) : v]));
console.log(JSON.stringify({ site: H.site, hall: r(H.hall), block: r(H.block), kitchen: r(H.kitchen), lobby: r(H.lobby), courtyard: r(H.courtyard), pool: r(H.pool), garden: r(H.garden), lift: r(H.lift), stairs: H.stairs.map(r), show: r(showcaseRoom(H)), wing: H.wingDepth, north0: r(H.north[0]), roomCount: H.roomCount }, null, 1));
console.log("campus gate", S.C.gateX.toFixed(2), "wall", JSON.stringify(r(S.C.wall)), "dropoff", JSON.stringify(r(S.C.dropoff)), "bay", JSON.stringify(r(S.C.bay)));
await s.close();
