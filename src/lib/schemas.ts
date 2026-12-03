import { z } from "astro/zod";

/**
 * Spec 5.3 picture metadata, as amended by the owner on 2026-12-02: the engineer-check gate is replaced by a
 * recorded credibility basis. A published picture still needs file, alt text, credit, licence, a source link and
 * a written reason it is credible. `checked_by` / `checked_on` are optional and shown if present.
 */
export const PICTURE_TYPES = ["photo", "illustration", "licensed"] as const;

export const pictureSchema = z
  .object({
    id: z.string().regex(/^[a-z0-9-]+$/),
    /** What the picture shows (for a placeholder: what it must show). A statement of content, not a claim. */
    caption: z.string().min(1),
    type: z.enum(PICTURE_TYPES),
    status: z.enum(["needed", "published"]).default("needed"),
    file: z.string().optional(),
    alt: z.string().optional(),
    credit: z.string().optional(),
    licence: z.string().optional(),
    source_url: z.url().optional(),
    /** Why this picture is judged credible (who made it, where it is published, how it was checked). */
    credibility: z.string().optional(),
    checked_by: z.string().optional(),
    checked_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    /** Literal false: a build error if anyone sets it to true. Instruction pictures are never AI-generated. */
    ai_generated: z.literal(false).default(false),
  })
  .strict()
  .superRefine((p, ctx) => {
    if (p.status !== "published") return;
    for (const k of ["file", "alt", "credit", "licence", "source_url", "credibility"] as const) {
      if (!p[k] || !String(p[k]).trim()) ctx.addIssue({ code: "custom", path: [k], message: `published picture "${p.id}" needs ${k}` });
    }
  });
export type Picture = z.infer<typeof pictureSchema>;

/** Third-party video, embedded from YouTube only (privacy-enhanced player, loaded on click). */
export const videoSchema = z
  .object({
    id: z.string().regex(/^[a-z0-9-]+$/),
    caption: z.string().min(1),
    youtube_id: z.string().regex(/^[A-Za-z0-9_-]{11}$/, "a YouTube id is 11 characters"),
    title: z.string().min(1),
    channel: z.string().min(1),
    channel_url: z.url(),
    language: z.enum(["en", "es"]),
    /** What we actually know about the creator and why the video is judged credible. Be exact about what was NOT checked. */
    credibility: z.string().min(1),
  })
  .strict();
export type Video = z.infer<typeof videoSchema>;

export const picturesFileSchema = z
  .object({ pictures: z.array(pictureSchema).min(1), videos: z.array(videoSchema).default([]) })
  .strict()
  .superRefine((f, ctx) => {
    const ids = [...f.pictures.map((p) => p.id), ...f.videos.map((v) => v.id)];
    if (new Set(ids).size !== ids.length) ctx.addIssue({ code: "custom", message: "duplicate picture/video ids" });
  });

/** Source registry entry (spec 5.2). */
export const sourceSchema = z
  .object({
    title: z.string(),
    /** Short name for inline citations, e.g. "NMAC 14.7.4". */
    short: z.string().optional(),
    publisher: z.string().optional(),
    edition: z.string(),
    access: z.enum(["free", "paid"]),
    url: z.url().optional(),
    /** Whether we hold a copy and how much of it has been read. Citations may only point at parts that were read. */
    read_status: z.enum(["not_obtained", "not_read", "partly_read", "read"]),
    notes: z.string().optional(),
  })
  .strict();

export const sourceRefSchema = z.object({ ref: z.string().regex(/^[A-Z][0-9]{1,2}$/).optional(), section: z.string().min(1), note: z.string().min(1) }).strict();

/**
 * One sentence of step text. Every statement must cite at least one source ref of the same step (spec: every
 * factual or technical statement carries a source). `compare` shows differing source values side by side (spec 5.2).
 */
export const statementSchema = z
  .object({
    text: z.string().min(1),
    cites: z.array(z.string().min(1)).min(1, "every statement needs at least one citation"),
    compare: z.array(z.object({ cite: z.string().min(1), value: z.string().min(1) }).strict()).min(2).optional(),
    /** Shown to readers as a flag, e.g. wording taken from a secondary reading that needs checking. */
    needs_check: z.string().optional(),
  })
  .strict();
export type Statement = z.infer<typeof statementSchema>;

export const stepContentSchema = z
  .object({
    overview: z.array(statementSchema).default([]),
    tools: z.array(statementSchema).default([]),
    instructions: z.array(statementSchema).default([]),
    checks: z.array(statementSchema).default([]),
    mistakes: z.array(statementSchema).default([]),
  })
  .strict();
export type StepContent = z.infer<typeof stepContentSchema>;

/** Problems with citations in step text: unknown refs, duplicate refs. */
export function statementIssues(content: StepContent, refs: string[]): string[] {
  const out: string[] = [];
  if (new Set(refs).size !== refs.length) out.push("duplicate source refs in one step");
  const known = new Set(refs);
  for (const [section, list] of Object.entries(content)) {
    (list as Statement[]).forEach((st, i) => {
      for (const c of st.cites) if (!known.has(c)) out.push(`${section}[${i}] cites unknown ref "${c}"`);
      for (const k of st.compare ?? []) if (!known.has(k.cite)) out.push(`${section}[${i}] compare cites unknown ref "${k.cite}"`);
    });
  }
  return out;
}

/** Fields every step file has. `sources` is added in content.config.ts so it can use reference(). */
export const stepBaseSchema = z
  .object({
    title: z.string(),
    order: z.number().int().min(1),
    status: z.enum(["draft", "reviewed"]),
    structural: z.boolean().default(false),
    purpose: z.string().min(1),
    /** Known source gaps, shown to readers and counted by the audit. */
    gaps: z.array(z.string()).default([]),
    content: stepContentSchema.default({ overview: [], tools: [], instructions: [], checks: [], mistakes: [] }),
    /** Spec 5.4: two independent checkers plus engineer sign-off. */
    reviewers: z.array(z.string()).default([]),
    engineer_signoff: z.object({ name: z.string(), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }).optional(),
  })
  .strict();

/** Spec 5.4 gate. `citationCount` is passed in because citations are added by the content config. */
export function reviewGateIssues(d: { status: string; reviewers: string[]; engineer_signoff?: unknown; gaps: string[] }, citationCount: number): string[] {
  if (d.status !== "reviewed") return [];
  const out: string[] = [];
  if (new Set(d.reviewers.map((r) => r.trim().toLowerCase())).size < 2) out.push("reviewed needs two different reviewers");
  if (!d.engineer_signoff) out.push("reviewed needs engineer sign-off");
  if (citationCount < 1) out.push("reviewed needs at least one source");
  if (d.gaps.length) out.push("reviewed steps cannot have open gaps");
  return out;
}
