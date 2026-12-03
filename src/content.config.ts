import { defineCollection, reference } from "astro:content";
import { glob } from "astro/loaders";
import { z } from "astro/zod";
import { reviewGateIssues, sourceRefSchema, sourceSchema, statementIssues, stepBaseSchema } from "./lib/schemas";

const sources = defineCollection({ loader: glob({ pattern: "*.yaml", base: "./content/sources" }), schema: sourceSchema });

const guidelines = defineCollection({
  loader: glob({ pattern: "**/*.{md,mdx}", base: "./content/guidelines" }),
  schema: stepBaseSchema
    .extend({ sources: z.array(sourceRefSchema.extend({ source: reference("sources") })).default([]) })
    .superRefine((d, ctx) => {
      for (const m of reviewGateIssues(d, d.sources.length)) ctx.addIssue({ code: "custom", message: m });
      const refs = d.sources.map((x) => x.ref).filter((r): r is string => !!r);
      for (const m of statementIssues(d.content, refs)) ctx.addIssue({ code: "custom", message: m });
    }),
});


export const collections = { sources, guidelines };
