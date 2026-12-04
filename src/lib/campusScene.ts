// Everything the perimeter wall page and the campus page need, worked out from the model files in one place.
import hotelJson from "../../content/models/hotel.json";
import hallJson from "../../content/models/meeting-hall.json";
import campusJson from "../../content/models/campus.json";
import paletteJson from "../../content/materials/rammed-earth-palette.json";
import { model as hallSchema, palette as paletteSchema, type ResolvedNote } from "./model-schema";
import { hotelModel } from "./hotel-schema";
import { campusModel } from "./campus-schema";
import { outerStairSteps, platformOuterRadius, rampLayout } from "./hallLayout";
import { hotelViews, layoutHacienda } from "./hotelLayout";
import { campusAnchors, campusTour, layoutCampus, wallTour, type CampusDims } from "./campusLayout";

export function campusScene() {
  const hall = hallSchema.parse(hallJson), hd = hall.dims, hotel = hotelModel.parse(hotelJson), campus = campusModel.parse(campusJson), palette = paletteSchema.parse(paletteJson);
  const fp = { east: platformOuterRadius(hd), west: platformOuterRadius(hd) + outerStairSteps(hd) * hd.outer_stairs_tread_m, northSouth: platformOuterRadius(hd), rampSide: rampLayout(hd).rOut };
  const site = hotel.site.options.find((o) => o.id === hotel.site.default_option)!;
  const H = layoutHacienda({ w: site.width_m, d: site.depth_m }, fp, hotel.dims);
  const cdims = campus.dims as unknown as CampusDims;
  const C = layoutCampus(H, cdims);
  const join = <T extends { id: string }>(paths: T[], stops: { id: string; label: string; hour: number; caption: string }[]) => stops.map((s) => {
    const p = paths.find((q) => q.id === s.id);
    if (!p) throw new Error(`The tour place "${s.id}" in campus.json has no path in campusLayout.ts`);
    return { ...p, ...s };
  });
  const campusTourStops = join(campusTour(C, H, hotel.dims, hd), campus.tour.stops);
  const wallTourStops = join(wallTour(C), campus.wall_tour.stops);
  const anchors = { ...campusAnchors(C) };
  const notes: Record<string, ResolvedNote> = {};
  for (const n of campus.hotspots) notes[`hotspot:${n.id}`] = { id: n.id, title: n.title, note: n.note, kind: "design", citations: [] };
  const mx = site.width_m / 2, mz = site.depth_m / 2;
  const aerial = { position: [mx - 105, 66, mz + 135] as [number, number, number], target: [mx, 0, mz + 4] as [number, number, number], fov: 50 };
  const shadowHalf: [number, number] = [(C.wall.x1 - C.wall.x0) / 2 + 10, (C.wall.z1 - C.wall.z0) / 2 + 10];
  void hotelViews;
  return { hall, hotel, campus, palette, H, C, cdims, campusTourStops, wallTourStops, anchors, notes, aerial, shadowHalf };
}
