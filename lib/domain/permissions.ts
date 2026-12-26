// Who may do what. One table, checked on the server for every change.
// Approving an invoice is not listed here: it follows the approval chain and
// the segregation-of-duties rules in approval.ts.

import type { Role } from "./approval";

export type Permission =
  | "invoice:enter" // register, code and re-check supplier invoices
  | "invoice:reject"
  | "vendor:edit" // create a supplier, change its bank account
  | "vendor:verify_iban" // second person confirming a bank account (never the one who changed it)
  | "po:create"
  | "payment:create" // payment run and SEPA file
  | "bank:reconcile" // import statements, confirm or set matches
  | "ar:import" // platform exports of service and professional invoices
  | "ar:dunning"
  | "users:manage";

const ALL: Role[] = ["AP_CLERK", "BUDGET_OWNER", "FINANCE_MANAGER", "OWNER"];

export const PERMISSIONS: Record<Permission, readonly Role[]> = {
  "invoice:enter": ["AP_CLERK", "FINANCE_MANAGER", "OWNER"],
  "invoice:reject": ALL,
  "vendor:edit": ["AP_CLERK", "FINANCE_MANAGER"],
  "vendor:verify_iban": ["AP_CLERK", "FINANCE_MANAGER", "OWNER"],
  "po:create": ["BUDGET_OWNER", "FINANCE_MANAGER", "OWNER"],
  // The clerk who enters invoices and supplier bank accounts never releases money.
  "payment:create": ["FINANCE_MANAGER", "OWNER"],
  "bank:reconcile": ["FINANCE_MANAGER", "OWNER"],
  "ar:import": ["AP_CLERK", "FINANCE_MANAGER", "OWNER"],
  "ar:dunning": ["AP_CLERK", "FINANCE_MANAGER", "OWNER"],
  "users:manage": ["OWNER"],
};

const LABEL: Record<Permission, string> = {
  "invoice:enter": "register or code supplier invoices",
  "invoice:reject": "reject invoices",
  "vendor:edit": "create suppliers or change their bank account",
  "vendor:verify_iban": "verify a supplier's bank account",
  "po:create": "create purchase orders",
  "payment:create": "create payment runs",
  "bank:reconcile": "import or reconcile bank statements",
  "ar:import": "import invoices from the platform",
  "ar:dunning": "record dunning letters",
  "users:manage": "manage users",
};

export const ROLES: readonly Role[] = ALL;

export function roleLabel(role: string): string {
  return role.replace("_", " ").toLowerCase();
}

export function can(role: string, permission: Permission): boolean {
  return (PERMISSIONS[permission] as readonly string[]).includes(role);
}

export function denialMessage(role: string, permission: Permission): string {
  return `Your role (${roleLabel(role)}) cannot ${LABEL[permission]}`;
}
