import { z } from "astro/zod";

const vec3 = z.tuple([z.number(), z.number(), z.number()]);
const sourceRef = z.object({ source: z.string().min(1), section: z.string().min(1) }).strict();

/** A note on the 3D page. Spec: every factual or technical statement carries a source. */
const noted = {
  id: z.string().regex(/^[a-z0-9-]+$/),
  title: z.string().min(1),
  note: z.string().min(1),
  check: z.string().optional(),
  /**
   * "source": a factual or technical note, must carry sources.
   * "design": describes a design choice of this illustrative model. It makes no technical claim, has no sources and no figures.
   */
  kind: z.enum(["source", "design"]).default("source"),
  sources: z.array(sourceRef).default([]),
};
/** Rule shared by every note: factual notes need a source, design notes must not carry figures or claims. */
export function noteIssues(n: { id: string; kind: string; note: string; sources: unknown[]; check?: string }): string[] {
  const out: string[] = [];
  if (n.kind === "source" && n.sources.length < 1) out.push(`${n.id}: a factual note needs at least one source`);
  if (n.kind === "design") {
    if (n.sources.length > 0) out.push(`${n.id}: a design note has no sources, make it a factual note instead`);
    if (/\d/.test(n.note)) out.push(`${n.id}: a design note must not contain figures`);
  }
  return out;
}

export const palette = z
  .object({
    material_id: z.literal("rammed_earth_exterior"),
    status: z.literal("illustrative"),
    status_note: z.string(),
    photo_source: z.string().nullable(),
    lift_height_m: z.number().positive(),
    lift_height_note: z.string(),
    tile_size_m: z.number().positive(),
    tile_note: z.string(),
    band_colours: z.array(z.string().regex(/^#[0-9a-fA-F]{6}$/)).min(4),
    band_lightness_jitter: z.number().min(0).max(0.3),
    speckle_density: z.number().min(0).max(0.1),
    stones_per_tile: z.number().int().min(0),
    building_shades: z.record(z.string(), z.object({ multiply: z.string().regex(/^#[0-9a-fA-F]{6}$/), note: z.string() }).strict()),
    ageing: z.object({ base_darkening: z.number().min(0).max(0.5), base_height_m: z.number().positive(), below_eaves_darkening: z.number().min(0).max(0.5), below_eaves_height_m: z.number().positive() }).strict(),
  })
  .strict();
export type Palette = z.infer<typeof palette>;

export const hallDims = z
  .object({
    internal_radius_m: z.number().positive(), wall_thickness_m: z.number().positive(), wall_height_m: z.number().positive(),
    plinth_height_m: z.number().positive(), bond_beam_depth_m: z.number().positive(), footing_depth_m: z.number().positive(), footing_width_m: z.number().positive(),
    buttress_count: z.number().int().positive(), buttress_width_m: z.number().positive(), buttress_projection_m: z.number().positive(),
    clerestory_sill_m: z.number().positive(), clerestory_head_m: z.number().positive(), clerestory_opening_width_m: z.number().positive(),
    entrance_width_m: z.number().positive(), entrance_height_m: z.number().positive(),
    roof_overhang_m: z.number().positive(), roof_pitch_deg: z.number().positive(), rafter_count: z.number().int().positive(),
    ceiling_edge_height_m: z.number().positive(), ceiling_centre_height_m: z.number().positive(), ceiling_slat_count: z.number().int().positive(), ceiling_slat_width_m: z.number().positive(),
    arena_radius_m: z.number().positive(), seat_rows: z.number().int().positive(), row_depth_m: z.number().positive(), riser_m: z.number().positive(), seat_width_m: z.number().positive(),
    aisle_width_m: z.number().positive(), aisle_count: z.number().int().min(2), seating_start_deg: z.number(), seating_sweep_deg: z.number().positive().max(359),
    platform_height_m: z.number().positive(), platform_width_m: z.number().positive(),
    outer_stairs_width_m: z.number().positive(), outer_stairs_riser_m: z.number().positive(), outer_stairs_tread_m: z.number().positive(),
    ramp_width_m: z.number().positive(), ramp_run_per_rise: z.number().positive(), ramp_end_gap_deg: z.number().min(0), carpet_width_m: z.number().positive(), ramp_carpet_width_m: z.number().positive(), rail_height_m: z.number().positive(),
    stage_stair_riser_m: z.number().positive(), stage_stair_tread_m: z.number().positive(), stage_ramp_width_m: z.number().positive(), stage_ramp_run_per_rise: z.number().positive(),
    toilet_depth_m: z.number().positive(), toilet_span_deg: z.number().positive(), toilet_height_m: z.number().positive(), toilet_door_width_m: z.number().positive(),
    stage_height_m: z.number().positive(), stage_inner_radius_m: z.number().positive(),
    slat_band_low_m: z.number().positive(), slat_band_high_m: z.number().positive(),
  })
  .strict();
export type HallDims = z.infer<typeof hallDims>;

export const model = z
  .object({
    id: z.string(),
    status: z.literal("illustrative"),
    status_note: z.string(),
    dims: hallDims,
    sun: z.object({ latitude_deg: z.number().min(-90).max(90), longitude_deg: z.number().min(-180).max(180), timezone: z.string(), day_of_year: z.number().int().min(1).max(366), day_label: z.string(), source: z.string() }).strict(),
    orientation: z.string(),
    presets: z.array(z.object({ id: z.string(), label: z.string(), position: vec3, target: vec3, hour: z.number().min(0).max(24), inside: z.boolean().default(false) }).strict()).min(1),
    presets_unavailable: z.array(z.object({ id: z.string(), label: z.string(), reason: z.string() }).strict()),
    hotspots: z.array(z.object({ ...noted, position: vec3 }).strict()).min(1),
    cutaway: z.object({ title: z.string(), layers: z.array(z.object(noted).strict()).min(3) }).strict(),
    tour: z
      .object({
        title: z.string(),
        duration_s: z.number().positive(),
        shots: z.array(z.object({
          ...noted, seconds: z.number().positive(), hour: z.number().min(0).max(24), ease: z.enum(["linear", "smooth"]).default("smooth"),
          keyframes: z.array(z.object({ pos: vec3, target: vec3 }).strict()).min(2),
        }).strict()).min(2),
      })
      .strict(),
    build_sequence: z
      .object({
        title: z.string(),
        duration_s: z.number().positive(),
        stages: z.array(z.object({ ...noted, from: z.number().min(0).max(1), to: z.number().min(0).max(1) }).strict()).min(5),
      })
      .strict(),
  })
  .strict()
  .superRefine((m, ctx) => {
    const all = [...m.hotspots, ...m.cutaway.layers, ...m.build_sequence.stages, ...m.tour.shots];
    for (const n of all) for (const msg of noteIssues(n)) ctx.addIssue({ code: "custom", message: msg });
    const st = m.build_sequence.stages;
    for (let i = 0; i < st.length; i++) {
      if (st[i]!.to <= st[i]!.from) ctx.addIssue({ code: "custom", message: `stage ${st[i]!.id}: to must be after from` });
      if (i > 0 && Math.abs(st[i]!.from - st[i - 1]!.to) > 1e-9) ctx.addIssue({ code: "custom", message: `stage ${st[i]!.id} does not start where the last one ends` });
    }
    if (st[0]!.from !== 0 || st[st.length - 1]!.to !== 1) ctx.addIssue({ code: "custom", message: "stages must cover 0 to 1" });
    const total = m.tour.shots.reduce((a, x) => a + x.seconds, 0);
    if (Math.abs(total - m.tour.duration_s) > 1e-6) ctx.addIssue({ code: "custom", message: `tour shots add up to ${total} s, not ${m.tour.duration_s} s` });
    for (const sh of m.tour.shots) if (sh.kind !== "design") ctx.addIssue({ code: "custom", message: `tour shot ${sh.id} must be a design note` });
  });
export type ModelData = z.infer<typeof model>;

/** A note with its sources resolved for display. */
export interface ResolvedNote { id: string; title: string; note: string; kind: "source" | "design"; check?: string; citations: { label: string; section: string }[] }
