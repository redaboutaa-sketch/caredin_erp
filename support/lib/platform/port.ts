// The only door between the support desk and the platform. Screens and services
// read persons, shifts and cases through these functions and keep no copy.
// Today the answers come from invented data (./fake); later from the platform's
// support API, with the agent's identity on every call.

import { build, type Account, type Case, type PendingCheck, type ProfessionalInvoice, type Shift } from "./fake";

export type { Account, Case, PendingCheck, ProfessionalInvoice, Shift, Freelancer, Institution } from "./fake";

export interface Platform {
  account(id: string): Promise<Account | undefined>;
  accounts(): Promise<Account[]>;
  shift(id: string): Promise<Shift | undefined>;
  shifts(): Promise<Shift[]>;
  cases(): Promise<Case[]>;
  pendingChecks(): Promise<PendingCheck[]>;
  professionalInvoices(freelancerId: string): Promise<ProfessionalInvoice[]>;
  act(action: PlatformAction, target: { accountId?: string; shiftId?: string; reference: string }): Promise<string>;
}

/**
 * Everything support can ask the platform to do. There is deliberately nothing
 * here that assigns a freelancer, touches a rate or records a payment.
 */
export const PLATFORM_ACTIONS = ["login_link", "missing_list", "remind_hours", "upload_link", "open_case", "block_account"] as const;
export type PlatformAction = (typeof PLATFORM_ACTIONS)[number];

const RESULT: Record<PlatformAction, string> = {
  login_link: "A new sign-in link was sent to the account's own verified e-mail address",
  missing_list: "The list of what is still missing was sent to the freelancer",
  remind_hours: "The institution was reminded to review the submitted hours",
  upload_link: "The link to the secure upload in the app was sent",
  open_case: "A case was opened in the platform; the platform's admin decides it",
  block_account: "The account was blocked in the platform",
};

export function fakePlatform(t0: number): Platform {
  const data = build(t0);
  return {
    account: async (id) => data.accounts.find((a) => a.id === id),
    accounts: async () => data.accounts,
    shift: async (id) => data.shifts.find((s) => s.id === id),
    shifts: async () => data.shifts,
    cases: async () => data.cases,
    pendingChecks: async () => data.checks,
    professionalInvoices: async (id) => data.professionalInvoices.filter((i) => i.freelancerId === id),
    // The stand-in changes nothing: it only says what the platform would have done.
    act: async (action) => `${RESULT[action]} (demo: nothing was really sent)`,
  };
}
