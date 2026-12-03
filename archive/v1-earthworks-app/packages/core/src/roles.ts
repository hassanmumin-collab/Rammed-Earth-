import { z } from "zod";

export const ROLES = ["owner", "architect", "engineer", "site_manager", "foreman", "admin"] as const;
export const RoleSchema = z.enum(ROLES);
export type Role = z.infer<typeof RoleSchema>;

export const STATUSES = ["draft", "provisional", "approved", "superseded"] as const;
export const StatusSchema = z.enum(STATUSES);
export type Status = z.infer<typeof StatusSchema>;

/** Spec section 2: only the Engineer can set a mix or design to Approved. */
export function canApprove(role: Role): boolean {
  return role === "engineer";
}

/** Spec section 3: Foreman mode cannot display a non-approved mix. */
export function isVisibleToForeman(status: Status): boolean {
  return status === "approved";
}

/** Whether a role may see a mix of the given status. */
export function canViewMix(role: Role, status: Status): boolean {
  return role === "foreman" ? isVisibleToForeman(status) : true;
}

export type AppArea =
  | "home" | "projects" | "site_soil" | "brief" | "design_options" | "architect_editor"
  | "mix_designer" | "approvals" | "foreman_home" | "task_card" | "qa_dashboard"
  | "cost_carbon" | "admin";

const ALL_STAFF: AppArea[] = ["home", "projects", "site_soil", "brief", "design_options", "architect_editor", "mix_designer", "approvals", "foreman_home", "task_card", "qa_dashboard", "cost_carbon", "admin"];

/** Screen access per role, derived from the spec section 2 and section 9. */
export const ROLE_AREAS: Record<Role, readonly AppArea[]> = {
  owner: ["home", "projects", "brief", "design_options", "cost_carbon"],
  architect: ["home", "projects", "brief", "design_options", "architect_editor", "cost_carbon"],
  engineer: ["home", "projects", "site_soil", "design_options", "mix_designer", "approvals", "qa_dashboard", "cost_carbon"],
  site_manager: ["home", "projects", "foreman_home", "task_card", "qa_dashboard"],
  foreman: ["foreman_home", "task_card"],
  admin: ALL_STAFF,
};

export function canAccess(role: Role, area: AppArea): boolean {
  return ROLE_AREAS[role].includes(area);
}

/** Landing path for each role after login. */
export function homePathForRole(role: Role): string {
  return role === "foreman" ? "/foreman" : "/";
}
