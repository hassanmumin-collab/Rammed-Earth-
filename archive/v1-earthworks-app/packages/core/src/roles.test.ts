import { describe, expect, it } from "vitest";
import { ROLES, canAccess, canApprove, canViewMix, homePathForRole, STATUSES } from "./roles";

describe("roles and access", () => {
  it("only the engineer can approve", () => {
    expect(ROLES.filter(canApprove)).toEqual(["engineer"]);
  });
  it("foreman sees only approved mixes; others see all", () => {
    expect(STATUSES.filter((s) => canViewMix("foreman", s))).toEqual(["approved"]);
    for (const r of ROLES.filter((r) => r !== "foreman")) expect(STATUSES.every((s) => canViewMix(r, s))).toBe(true);
  });
  it("foreman is limited to foreman screens and lands on /foreman", () => {
    expect(canAccess("foreman", "foreman_home")).toBe(true);
    expect(canAccess("foreman", "approvals")).toBe(false);
    expect(canAccess("foreman", "admin")).toBe(false);
    expect(homePathForRole("foreman")).toBe("/foreman");
    expect(homePathForRole("owner")).toBe("/");
  });
  it("approvals queue is engineer (and admin) only; admin screens admin only", () => {
    expect(ROLES.filter((r) => canAccess(r, "approvals"))).toEqual(["engineer", "admin"]);
    expect(ROLES.filter((r) => canAccess(r, "admin"))).toEqual(["admin"]);
  });
});
