import { z } from "astro/zod";
import { noteIssues } from "./model-schema";

const num = z.number().positive();
export const hotelModel = z
  .object({
    id: z.literal("hotel"), title: z.string(), status: z.literal("illustrative"), status_note: z.string(), decision: z.string(),
    site: z.object({
      plots: num, plots_first: num, plots_added: num, plot_side_m: num, shape_assumption: z.string(), perimeter_wall: z.string(), default_option: z.string(),
      options: z.array(z.object({ id: z.string(), label: z.string(), width_m: num, depth_m: num }).strict()).min(1),
    }).strict(),
    dims: z.object({
      room_width_m: num, room_depth_m: num, gallery_depth_m: num, compact_room_width_m: num, courtyard_min_width_m: num, courtyard_min_depth_m: num, block_depth_m: num,
      plaza_m: num, hall_edge_gap_m: z.number().min(0), wing_gap_m: z.number().min(0), hall_clearance_m: z.number().min(0), room_min_width_m: num, floors: z.literal(2), floor_height_m: num,
      gallery_column_spacing_m: num, stair_count: z.literal(2), pool_length_m: num, pool_width_m: num, deck_width_m: num, stair_width_m: num, stair_length_m: num, lift_size_m: num, slab_m: num, back_wall_m: num, garden_m: num, promenade_width_m: num, garden_pool_width_m: num, lantern_spacing_m: num, kitchen_length_m: num, service_length_m: num, window_width_m: num, tree_gap_m: num, restaurant_roof_clear_m: num,
    }).strict(),
    programme: z.record(z.string(), z.boolean()),
    hotspots: z.array(z.object({ id: z.string(), title: z.string(), kind: z.literal("design"), sources: z.array(z.any()).max(0), note: z.string() }).strict()).min(1),
    tour: z.object({ title: z.string(), stops: z.array(z.object({ id: z.string(), label: z.string(), hour: z.number().min(0).max(24), caption: z.string() }).strict()).min(1) }).strict(),
  })
  .strict()
  .superRefine((m, ctx) => {
    for (const n of m.hotspots) for (const msg of noteIssues({ ...n, sources: n.sources })) ctx.addIssue({ code: "custom", message: msg });
    for (const t of m.tour.stops) for (const msg of noteIssues({ id: t.id, kind: "design", note: t.caption, sources: [] })) ctx.addIssue({ code: "custom", message: msg });
    if (!m.site.options.some((o) => o.id === m.site.default_option)) ctx.addIssue({ code: "custom", message: "default_option is not one of the site options" });
  });
export type HotelModel = z.infer<typeof hotelModel>;
