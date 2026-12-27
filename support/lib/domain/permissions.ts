// What each role may do. Checked in the services, never only on the screen.
// Roles are functions, not persons: several people can hold the same one.

export type Role = "SUPPORT_LEAD" | "SUPPORT_AGENT" | "IT_ADMIN" | "AI_ASSISTANT";

export type Permission =
  | "reply" | "note" | "close" | "colour" | "buttons"
  | "block:request" | "block:approve"
  | "safety" | "pii" | "audit:read" | "demo";

const TABLE: Record<Role, Permission[]> = {
  SUPPORT_LEAD: ["reply", "note", "close", "colour", "buttons", "block:request", "safety", "pii", "audit:read", "demo"],
  SUPPORT_AGENT: ["reply", "note", "close", "colour", "buttons", "pii", "demo"],
  // IT sees questions with personal data masked, and approves what support may only request.
  IT_ADMIN: ["note", "block:approve", "audit:read", "demo"],
  // Reads along and may prepare a draft. It never sends, and never sees the restricted list.
  AI_ASSISTANT: ["pii"],
};

export const ROLE_LABEL: Record<Role, string> = {
  SUPPORT_LEAD: "Support lead", SUPPORT_AGENT: "Support agent", IT_ADMIN: "IT admin", AI_ASSISTANT: "AI assistant (drafts only)",
};

export const can = (role: Role, p: Permission) => TABLE[role]?.includes(p) ?? false;

export class Forbidden extends Error {
  constructor(what: string) { super(`Your role may not ${what}.`); this.name = "Forbidden"; }
}

export function requireCan(role: Role, p: Permission, what: string): void {
  if (!can(role, p)) throw new Forbidden(what);
}
