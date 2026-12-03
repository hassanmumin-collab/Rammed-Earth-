import type { AppArea } from "@earthworks/core";

export interface RouteDef { path: string; area: AppArea; navKey: string }

/** Single source of truth for role-based routing. Access comes from core ROLE_AREAS. */
export const ROUTES: readonly RouteDef[] = [
  { path: "/", area: "home", navKey: "nav.home" },
  { path: "/projects", area: "projects", navKey: "nav.projects" },
  { path: "/approvals", area: "approvals", navKey: "nav.approvals" },
  { path: "/foreman", area: "foreman_home", navKey: "nav.foreman" },
  { path: "/admin", area: "admin", navKey: "nav.admin" },
];
