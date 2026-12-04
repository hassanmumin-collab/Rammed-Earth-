import { z } from "astro/zod";
import { noteIssues } from "./model-schema";

const num = z.number().positive();
const stop = z.object({ id: z.string(), label: z.string(), hour: z.number().min(0).max(24), caption: z.string() }).strict();
const tourShape = z.object({ title: z.string(), stops: z.array(stop).min(2) }).strict();
export const campusModel = z
  .object({
    id: z.literal("campus"), title: z.string(), status: z.literal("illustrative"), status_note: z.string(),
    dims: z.record(z.string(), num),
    species: z.array(z.string()).min(5),
    hotspots: z.array(z.object({ id: z.string(), title: z.string(), kind: z.literal("design"), sources: z.array(z.any()).max(0), note: z.string() }).strict()).min(1),
    tour: tourShape, wall_tour: tourShape,
  })
  .strict()
  .superRefine((m, ctx) => {
    for (const n of m.hotspots) for (const msg of noteIssues({ ...n, sources: n.sources })) ctx.addIssue({ code: "custom", message: msg });
    for (const t of [...m.tour.stops, ...m.wall_tour.stops]) for (const msg of noteIssues({ id: t.id, kind: "design", note: t.caption, sources: [] })) ctx.addIssue({ code: "custom", message: msg });
    // the page must never claim the wall is blast-proof, blast-resistant or certified (SPEC 6.5)
    const all = JSON.stringify(m).toLowerCase();
    if (/blast[- ]?(proof|resistant)|bomb[- ]?proof|certified/.test(all)) ctx.addIssue({ code: "custom", message: "The notes must not use the words blast-proof, blast-resistant or certified (SPEC 6.5); only the mandatory label may say certified" });
  });
export type CampusModel = z.infer<typeof campusModel>;
