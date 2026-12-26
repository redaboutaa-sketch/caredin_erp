// Finance Hub accounts: who may sign in, and with which role. Managed by the owner.
// Passwords and sign-in live with the identity provider; nothing secret is stored here.

import { all, get, run, tx, newId, nowIso } from "../db";
import { audit } from "./audit";
import { requireCan } from "./access";
import { ROLES } from "../domain/permissions";
import type { Role } from "../domain/approval";

export interface UserRow {
  id: string; name: string; email: string; role: Role; cost_center: string | null; active: number;
  auth_id: string | null; created_at: string | null; last_login_at: string | null;
}

export function listUsers(): Promise<UserRow[]> {
  return all<UserRow>("SELECT * FROM users ORDER BY active DESC, name");
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function checkRole(role: string): asserts role is Role {
  if (!(ROLES as readonly string[]).includes(role)) throw new Error("Choose a role");
}

async function otherActiveOwners(exceptId: string): Promise<number> {
  return (await get<{ n: number }>("SELECT COUNT(*) AS n FROM users WHERE role = 'OWNER' AND active = 1 AND id <> ?", exceptId))!.n;
}

/** Adds a person. They can sign in once they also have a sign-in account for the same e-mail address. */
export async function createUser(input: { name: string; email: string; role: string }, actor: string): Promise<string> {
  await requireCan(actor, "users:manage");
  const name = input.name.trim();
  const email = input.email.trim().toLowerCase();
  if (!name) throw new Error("Give the person's name");
  if (!EMAIL.test(email)) throw new Error("Give a valid e-mail address");
  checkRole(input.role);
  if (await get("SELECT id FROM users WHERE lower(email) = ?", email)) throw new Error("This e-mail address already has an account");
  const id = newId("u");
  await tx(async () => {
    await run("INSERT INTO users (id, name, email, role, active, created_at) VALUES (?, ?, ?, ?, 1, ?)", id, name, email, input.role, nowIso());
    await audit(actor, "USER_CREATED", "user", id, { email, role: input.role });
  });
  return id;
}

export async function setUserRole(userId: string, role: string, actor: string): Promise<void> {
  await requireCan(actor, "users:manage");
  checkRole(role);
  if (userId === actor) throw new Error("Segregation of duties: you cannot change your own role");
  const user = await get<UserRow>("SELECT * FROM users WHERE id = ?", userId);
  if (!user) throw new Error("Unknown user");
  if (user.role === role) return;
  if (user.role === "OWNER" && user.active === 1 && (await otherActiveOwners(userId)) === 0) throw new Error("At least one active owner must remain");
  await tx(async () => {
    await run("UPDATE users SET role = ? WHERE id = ?", role, userId);
    // A cost center is approved by a budget owner: it cannot stay with someone who no longer is one.
    if (role !== "BUDGET_OWNER") await run("UPDATE cost_centers SET owner_id = NULL WHERE owner_id = ?", userId);
    await audit(actor, "USER_ROLE_CHANGED", "user", userId, { from: user.role, to: role });
  });
}

export async function setUserActive(userId: string, active: boolean, actor: string): Promise<void> {
  await requireCan(actor, "users:manage");
  if (userId === actor) throw new Error("You cannot deactivate your own account");
  const user = await get<UserRow>("SELECT * FROM users WHERE id = ?", userId);
  if (!user) throw new Error("Unknown user");
  if (!active && user.role === "OWNER" && (await otherActiveOwners(userId)) === 0) throw new Error("At least one active owner must remain");
  await tx(async () => {
    await run("UPDATE users SET active = ? WHERE id = ?", active ? 1 : 0, userId);
    if (!active) await run("UPDATE cost_centers SET owner_id = NULL WHERE owner_id = ?", userId);
    await audit(actor, active ? "USER_REACTIVATED" : "USER_DEACTIVATED", "user", userId);
  });
}

/** The budget owner of a cost center gives the first approval on its invoices. */
export async function setCostCenterOwner(code: string, userId: string | null, actor: string): Promise<void> {
  await requireCan(actor, "users:manage");
  if (userId) {
    const user = await get<UserRow>("SELECT * FROM users WHERE id = ?", userId);
    if (!user || user.active !== 1 || user.role !== "BUDGET_OWNER") throw new Error("Choose an active user with the budget owner role");
  }
  if (!(await get("SELECT code FROM cost_centers WHERE code = ?", code))) throw new Error("Unknown cost center");
  await run("UPDATE cost_centers SET owner_id = ? WHERE code = ?", userId, code);
  await audit(actor, "COST_CENTER_OWNER_CHANGED", "cost_center", code, { owner: userId });
}

export async function recordSignIn(userId: string): Promise<void> {
  await run("UPDATE users SET last_login_at = ? WHERE id = ?", nowIso(), userId);
  await audit(userId, "SIGNED_IN", "user", userId);
}
