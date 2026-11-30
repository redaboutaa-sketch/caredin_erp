// Duplicate invoice detection: the most common AP leakage (same invoice
// received by e-mail and by post, or re-sent as a reminder).

import { daysBetween } from "./money";

export interface DuplicateCandidate {
  id?: string;
  vendorId: string | null;
  invoiceNumber: string;
  invoiceDate: string;
  grossCents: number;
}

export interface DuplicateResult {
  level: "NONE" | "SUSPECTED" | "HARD";
  matchId?: string;
  reason?: string;
}

export function normalizeInvoiceNumber(n: string): string {
  return n.toUpperCase().replace(/[^A-Z0-9]/g, "").replace(/(^|[A-Z])0+(?=\d)/g, "$1");
}

export function findDuplicate(candidate: DuplicateCandidate, existing: DuplicateCandidate[]): DuplicateResult {
  const number = normalizeInvoiceNumber(candidate.invoiceNumber);
  const others = existing.filter((e) => e.id !== candidate.id && e.vendorId === candidate.vendorId);
  const hard = others.find((e) => normalizeInvoiceNumber(e.invoiceNumber) === number);
  if (hard) return { level: "HARD", matchId: hard.id, reason: `Same supplier and invoice number as ${hard.invoiceNumber}` };
  const soft = others.find(
    (e) => e.grossCents === candidate.grossCents && Math.abs(daysBetween(e.invoiceDate, candidate.invoiceDate)) <= 7,
  );
  if (soft) {
    return {
      level: "SUSPECTED",
      matchId: soft.id,
      reason: `Same supplier and amount within 7 days of invoice ${soft.invoiceNumber}`,
    };
  }
  return { level: "NONE" };
}
