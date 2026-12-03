import { z } from "zod";

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const KEY = /^[a-z0-9_]+(\.[a-z0-9_]+)*$/;
const SEMVER = /^\d+\.\d+\.\d+$/;

const nonEmpty = (s: string | null | undefined): s is string => typeof s === "string" && s.trim().length > 0;

/**
 * One engineering/cost/carbon value. Spec section 3: value, unit, source (document + clause),
 * reviewed_by, reviewed_on. A null value is allowed only with a TODO; a non-null value needs a source.
 */
export const ConfigValueSchema = z
  .object({
    value: z.unknown().refine((v) => v !== undefined, "value is required (use null if unknown)"),
    unit: z.string().min(1, "unit is required (use \"-\" for dimensionless)"),
    source: z.string().nullable(),
    reviewed_by: z.string().nullable(),
    reviewed_on: z.string().regex(ISO_DATE, "reviewed_on must be YYYY-MM-DD").nullable(),
    todo: z.string().optional(),
  })
  .strict()
  .superRefine((v, ctx) => {
    if (v.value === null) {
      if (!nonEmpty(v.todo)) ctx.addIssue({ code: "custom", path: ["todo"], message: "null value must carry a TODO" });
    } else if (!nonEmpty(v.source)) {
      ctx.addIssue({ code: "custom", path: ["source"], message: "value has no source citation (document name and clause)" });
    }
  });
export type ConfigValue = z.infer<typeof ConfigValueSchema>;

export const ConfigFileSchema = z
  .object({
    config_version: z.string({ invalid_type_error: "config_version must be a MAJOR.MINOR.PATCH string" }).regex(SEMVER, "config_version must be MAJOR.MINOR.PATCH"),
    description: z.string().optional(),
    values: z.record(z.string().regex(KEY, "keys are dotted lowercase_snake"), ConfigValueSchema),
  })
  .strict();
export type ConfigFile = z.infer<typeof ConfigFileSchema>;
