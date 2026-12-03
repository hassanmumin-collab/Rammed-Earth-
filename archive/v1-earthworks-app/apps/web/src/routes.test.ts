import { describe, expect, it } from "vitest";
import { ROLES, canAccess, homePathForRole } from "@earthworks/core";
import { ROUTES } from "./routes";

const paths = (role: (typeof ROLES)[number]) => ROUTES.filter((r) => canAccess(role, r.area)).map((r) => r.path);

describe("role-based routing", () => {
  it("every role's landing page is a route it may open", () => {
    for (const role of ROLES) {
      const home = homePathForRole(role);
      expect(ROUTES.some((r) => r.path === home && canAccess(role, r.area)), `${role} -> ${home}`).toBe(true);
    }
  });
  it("foreman reaches only the foreman screen", () => {
    expect(paths("foreman")).toEqual(["/foreman"]);
  });
  it("only engineer and admin reach approvals; only admin reaches admin", () => {
    expect(ROLES.filter((r) => paths(r).includes("/approvals"))).toEqual(["engineer", "admin"]);
    expect(ROLES.filter((r) => paths(r).includes("/admin"))).toEqual(["admin"]);
  });
});
