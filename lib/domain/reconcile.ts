// Automatic bank reconciliation: proposes, for each bank transaction, the
// open item it settles. Confidence >= AUTO_THRESHOLD is booked automatically,
// anything lower goes to a review queue.

import { normalizeInvoiceNumber } from "./duplicates";
import { normalizeIban } from "./iban";

export const AUTO_THRESHOLD = 0.95;

export interface BankTx {
  bookingDate?: string;
  amountCents: number;
  counterpartyName: string | null;
  counterpartyIban: string | null;
  remittance: string | null;
  endToEndId: string | null;
}

export interface ReconcileContext {
  paymentItems: { endToEndId: string; invoiceId: string; amountCents: number }[];
  apOpen: {
    id: string;
    invoiceNumber: string;
    grossCents: number;
    invoiceDate?: string;
    vendorName: string;
    vendorIban: string | null;
    vendorKeywords: string[];
  }[];
  arOpen: { id: string; invoiceNumber: string; grossCents: number; customerName: string }[];
  feeKeywords: string[];
}

export interface MatchProposal {
  type: "AP_INVOICE" | "AR_INVOICE" | "BANK_FEE" | "NONE";
  id?: string;
  confidence: number;
  reason: string;
}

const squash = (s: string | null) => normalizeInvoiceNumber(s ?? "");

function words(s: string): string[] {
  return s
    .toLowerCase()
    .replace(/\b(b\.?v\.?|n\.?v\.?|stichting|inc|ltd|gmbh|llc|holding)\b/g, " ")
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 2);
}

/** Share of the customer's name words found in the counterparty name. */
export function nameSimilarity(a: string | null, b: string | null): number {
  if (!a || !b) return 0;
  const wb = words(b);
  if (wb.length === 0) return 0;
  const wa = new Set(words(a));
  return wb.filter((w) => wa.has(w)).length / wb.length;
}

export function proposeMatch(tx: BankTx, ctx: ReconcileContext): MatchProposal {
  const remit = squash(tx.remittance);
  const name = (tx.counterpartyName ?? "").toLowerCase();

  if (tx.amountCents < 0) {
    const amount = -tx.amountCents;
    if (tx.endToEndId) {
      const item = ctx.paymentItems.find((p) => p.endToEndId === tx.endToEndId);
      if (item && item.amountCents === amount)
        return { type: "AP_INVOICE", id: item.invoiceId, confidence: 1, reason: "Payment run reference (end-to-end id)" };
    }
    const byNumber = ctx.apOpen.find(
      (i) => i.grossCents === amount && squash(i.invoiceNumber).length >= 4 && remit.includes(squash(i.invoiceNumber)),
    );
    if (byNumber) return { type: "AP_INVOICE", id: byNumber.id, confidence: 0.97, reason: "Invoice number and amount in the description" };
    const iban = normalizeIban(tx.counterpartyIban);
    const byIban = ctx.apOpen.filter((i) => i.grossCents === amount && iban && normalizeIban(i.vendorIban) === iban);
    if (byIban.length === 1) return { type: "AP_INVOICE", id: byIban[0].id, confidence: 0.96, reason: "Supplier IBAN and amount (direct debit)" };
    const byKeyword = ctx.apOpen.filter(
      (i) => i.grossCents === amount && i.vendorKeywords.some((k) => k && (name.includes(k) || (tx.remittance ?? "").toLowerCase().includes(k))),
    );
    if (byKeyword.length === 1) {
      // A card statement carries the merchant name: exact amount + merchant name of a single open invoice is reliable.
      const inName = byKeyword[0].vendorKeywords.some((k) => k && name.includes(k));
      return { type: "AP_INVOICE", id: byKeyword[0].id, confidence: inName ? 0.95 : 0.9, reason: "Supplier name and exact amount (card payment)" };
    }
    if (byKeyword.length > 1 && tx.bookingDate) {
      // Same subscription amount every month: take the invoice dated closest to the charge,
      // and trust it only when the next candidate is clearly further away.
      const dist = (d?: string) => (d ? Math.abs(Date.parse(tx.bookingDate!) - Date.parse(d)) / 86_400_000 : Infinity);
      const ranked = [...byKeyword].sort((a, b) => dist(a.invoiceDate) - dist(b.invoiceDate));
      const [best, next] = ranked;
      if (dist(best.invoiceDate) <= 7) {
        const clear = dist(next.invoiceDate) >= 20;
        return { type: "AP_INVOICE", id: best.id, confidence: clear ? 0.95 : 0.8, reason: "Supplier name, exact amount and closest invoice date (card payment)" };
      }
    }
    if (ctx.feeKeywords.some((k) => name.includes(k) || (tx.remittance ?? "").toLowerCase().includes(k)) && amount < 10_000) {
      return { type: "BANK_FEE", confidence: 0.96, reason: "Bank charges" };
    }
    return { type: "NONE", confidence: 0, reason: "No open supplier invoice for this amount" };
  }

  const amount = tx.amountCents;
  const byNumber = ctx.arOpen.find((i) => remit.includes(squash(i.invoiceNumber)));
  if (byNumber) {
    if (byNumber.grossCents === amount)
      return { type: "AR_INVOICE", id: byNumber.id, confidence: 0.99, reason: "Invoice number and amount" };
    return {
      type: "AR_INVOICE",
      id: byNumber.id,
      confidence: 0.6,
      reason: `Invoice number found but amount differs (${(byNumber.grossCents - amount) / 100} EUR open)`,
    };
  }
  const byAmount = ctx.arOpen
    .filter((i) => i.grossCents === amount)
    .map((i) => ({ i, sim: nameSimilarity(tx.counterpartyName, i.customerName) }))
    .sort((a, b) => b.sim - a.sim);
  if (byAmount.length > 0 && byAmount[0].sim >= 0.5) {
    const unique = byAmount.length === 1;
    return {
      type: "AR_INVOICE",
      id: byAmount[0].i.id,
      confidence: unique ? 0.85 : 0.7,
      reason: `Amount and customer name match${unique ? "" : " (several invoices with this amount)"}`,
    };
  }
  return { type: "NONE", confidence: 0, reason: "No open customer invoice found" };
}
