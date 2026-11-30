// Approval routing (delegation of authority) and segregation of duties.

import type { Check } from "./checks";
import { worstStatus } from "./checks";

export type Role = "AP_CLERK" | "BUDGET_OWNER" | "FINANCE_MANAGER" | "OWNER";

export interface ApprovalPolicy {
  touchlessMaxCents: number; // matched invoices from known suppliers under this amount need no human
  budgetOwnerMaxCents: number; // up to this amount the budget owner alone approves
  financeMaxCents: number; // up to this amount budget owner + finance manager; above it the owner too
}

export const DEFAULT_POLICY: ApprovalPolicy = {
  touchlessMaxCents: 50_000,
  budgetOwnerMaxCents: 250_000,
  financeMaxCents: 1_000_000,
};

/** Roles that must approve, in order. An empty list means touchless approval. */
export function requiredApprovals(netCents: number, checks: Check[], policy: ApprovalPolicy = DEFAULT_POLICY): Role[] {
  const worst = worstStatus(checks);
  if (worst === "FAIL") return [];
  const matched = checks.find((c) => c.id === "match")?.status === "PASS";
  if (worst === "PASS" && matched && netCents <= policy.touchlessMaxCents) return [];
  const roles: Role[] = ["BUDGET_OWNER"];
  if (netCents > policy.budgetOwnerMaxCents || worst === "WARN") roles.push("FINANCE_MANAGER");
  if (netCents > policy.financeMaxCents) roles.push("OWNER");
  return roles;
}

export interface Approver {
  id: string;
  role: Role;
  costCenters: string[]; // cost centers this person is budget owner of
}

/** Next role still waiting for a decision, or null when all approvals are in. */
export function nextPendingRole(required: Role[], approvedRoles: Role[]): Role | null {
  return required.find((r) => !approvedRoles.includes(r)) ?? null;
}

export function canApprove(
  user: Approver,
  invoice: { enteredBy: string | null; costCenter: string | null; required: Role[] },
  decisions: { userId: string; role: Role }[],
): { ok: boolean; reason?: string } {
  const pending = nextPendingRole(invoice.required, decisions.map((d) => d.role));
  if (!pending) return { ok: false, reason: "No approval pending" };
  if (user.id === invoice.enteredBy) return { ok: false, reason: "Segregation of duties: you entered this invoice" };
  if (decisions.some((d) => d.userId === user.id)) return { ok: false, reason: "You already approved this invoice" };
  // The owner may approve any step; others only their own role.
  if (user.role !== pending && user.role !== "OWNER") return { ok: false, reason: `Waiting for ${pending.replace("_", " ").toLowerCase()}` };
  if (pending === "BUDGET_OWNER" && user.role === "BUDGET_OWNER" && !user.costCenters.includes(invoice.costCenter ?? "")) {
    return { ok: false, reason: "Only the owner of this cost center can approve" };
  }
  return { ok: true };
}
