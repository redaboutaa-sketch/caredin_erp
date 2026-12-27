// The customer card and the shift card. Read from the platform at the moment
// of display, shown according to the role, and recorded: who saw which card.

import { get } from "../db";
import { can } from "../domain/permissions";
import type { Account, Case, PendingCheck, ProfessionalInvoice, Shift } from "../platform/port";
import { audit, NotFound, now, platform, type User } from "./core";
import { maskUnless } from "./questions";

function shown(a: Account, pii: boolean): Account {
  if (pii) return a;
  if (a.type === "freelancer") return { ...a, name: `Freelancer ${a.id}`, phone: maskUnless(false, a.phone), email: maskUnless(false, a.email) };
  return { ...a, name: `Institution ${a.id}`, contacts: a.contacts.map((c, i) => ({ ...c, name: `Contact ${i + 1}`, phone: maskUnless(false, c.phone), email: maskUnless(false, c.email) })) };
}

async function recordView(user: User, entity: string, id: string): Promise<void> {
  // One line per person, card and quarter of an hour is enough to answer "who saw this".
  const since = (await now()) - 15 * 60_000;
  if (await get("SELECT 1 FROM audit_log WHERE actor_id = ? AND action = 'Viewed card' AND entity = ? AND entity_id = ? AND at > ?", user.id, entity, id, since)) return;
  await audit(user.id, "Viewed card", entity, id);
}

export async function accountCard(user: User, id: string): Promise<{ account: Account; shifts: Shift[]; invoices: ProfessionalInvoice[] }> {
  const p = await platform();
  const a = await p.account(id);
  if (!a) throw new NotFound("This account does not exist");
  await recordView(user, "account", id);
  const shifts = (await p.shifts()).filter((s) => s.institutionId === id || s.freelancerId === id).sort((x, y) => y.start - x.start);
  return { account: shown(a, can(user.role, "pii")), shifts, invoices: a.type === "freelancer" ? await p.professionalInvoices(id) : [] };
}

export async function accountList(user: User): Promise<Account[]> {
  const pii = can(user.role, "pii");
  return (await (await platform()).accounts()).map((a) => shown(a, pii));
}

export async function accountName(user: User, id: string | null): Promise<string> {
  if (!id) return "—";
  const a = await (await platform()).account(id);
  return a ? shown(a, can(user.role, "pii")).name : id;
}

export async function shiftCard(user: User, id: string): Promise<{ shift: Shift; institution: string; freelancer: string }> {
  const s = await (await platform()).shift(id);
  if (!s) throw new NotFound("This shift does not exist");
  await recordView(user, "shift", id);
  const pii = can(user.role, "pii");
  return {
    shift: pii ? s : { ...s, onsite: { name: "On-site contact", phone: maskUnless(false, s.onsite.phone) } },
    institution: await accountName(user, s.institutionId),
    freelancer: s.freelancerId ? await accountName(user, s.freelancerId) : "Nobody",
  };
}

export const shiftList = async (): Promise<Shift[]> => (await (await platform()).shifts()).sort((a, b) => a.start - b.start);
export const caseList = async (): Promise<Case[]> => (await (await platform()).cases()).sort((a, b) => b.openedAt - a.openedAt);
export const checkList = async (): Promise<PendingCheck[]> => (await (await platform()).pendingChecks()).sort((a, b) => a.since - b.since);
