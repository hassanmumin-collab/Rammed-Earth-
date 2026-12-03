import { z } from "zod";
import { RoleSchema, StatusSchema } from "./roles";

// Subset of the spec section 6 data model needed by M0. Other entities arrive with their milestones.
export const ProjectSchema = z.object({
  id: z.string().uuid(),
  name: z.string().min(1),
  country: z.string().min(1),
  city: z.string().min(1),
  site_coordinates: z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) }).nullable(),
  climate_zone: z.string().nullable(),
  seismic_zone: z.string().nullable(),
  standard_set_id: z.string().nullable(),
  config_version: z.string().nullable(),
  status: StatusSchema,
});
export type Project = z.infer<typeof ProjectSchema>;

export const ProfileSchema = z.object({
  id: z.string().uuid(),
  full_name: z.string().nullable(),
  role: RoleSchema,
  language: z.enum(["en", "so", "sw"]),
});
export type Profile = z.infer<typeof ProfileSchema>;

export const AuditLogEntrySchema = z.object({
  id: z.number().int(),
  user_id: z.string().uuid().nullable(),
  action: z.enum(["create", "update", "approve", "delete"]),
  table_name: z.string(),
  record_id: z.string(),
  config_version: z.string().nullable(),
  created_at: z.string(),
});
export type AuditLogEntry = z.infer<typeof AuditLogEntrySchema>;
