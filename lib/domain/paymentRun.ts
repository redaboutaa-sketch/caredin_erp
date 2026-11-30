// Payment proposal: which approved invoices go into the next SEPA batch.

import { addDays } from "./money";
import { isValidIban } from "./iban";

export interface PayableInvoice {
  id: string;
  status: string;
  dueDate: string;
  grossCents: number;
  vendorName: string;
  paymentMethod: string;
  iban: string | null;
  ibanVerified: boolean;
}

export interface Proposal {
  selected: PayableInvoice[];
  excluded: { invoice: PayableInvoice; reason: string }[];
  totalCents: number;
}

/** Pays approved transfer invoices due within the horizon, so they are paid on time but not early. */
export function proposePaymentRun(invoices: PayableInvoice[], executionDate: string, horizonDays = 7): Proposal {
  const limit = addDays(executionDate, horizonDays);
  const selected: PayableInvoice[] = [];
  const excluded: Proposal["excluded"] = [];
  for (const inv of invoices) {
    if (inv.status !== "APPROVED") continue;
    if (inv.paymentMethod !== "TRANSFER") {
      excluded.push({ invoice: inv, reason: inv.paymentMethod === "CARD" ? "Paid by card" : "Collected by direct debit" });
    } else if (!inv.iban || !isValidIban(inv.iban)) excluded.push({ invoice: inv, reason: "Invalid IBAN" });
    else if (!inv.ibanVerified) excluded.push({ invoice: inv, reason: "IBAN change not verified" });
    else if (inv.dueDate > limit) excluded.push({ invoice: inv, reason: `Due ${inv.dueDate}, after the run horizon` });
    else selected.push(inv);
  }
  return { selected, excluded, totalCents: selected.reduce((s, i) => s + i.grossCents, 0) };
}
