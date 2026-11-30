// Matching a supplier invoice to a purchase order or a subscription contract.
// CaredIn buys mostly subscriptions (hosting, SaaS, AI), so a "PO" is often a
// contract with an expected amount per period.

export interface PoForMatch {
  id: string;
  number: string;
  vendorId: string;
  kind: "ONE_OFF" | "SUBSCRIPTION";
  amountCents: number;
  tolerancePct: number;
  validFrom: string;
  validTo: string | null;
  status: "DRAFT" | "OPEN" | "CLOSED";
  consumedCents: number; // net already invoiced against the PO (one-off only)
}

export type MatchStatus = "MATCHED" | "PRICE_VARIANCE" | "BUDGET_EXCEEDED" | "PO_NOT_VALID" | "NO_PO" | "NOT_REQUIRED";

export interface MatchResult {
  status: MatchStatus;
  poId?: string;
  variancePct?: number;
  message: string;
}

function validAt(po: PoForMatch, date: string): boolean {
  return po.status === "OPEN" && po.validFrom <= date && (po.validTo === null || po.validTo >= date);
}

export function matchInvoiceToPo(
  invoice: { netCents: number; invoiceDate: string },
  po: PoForMatch | null,
  poRequired: boolean,
): MatchResult {
  if (!po) {
    return poRequired
      ? { status: "NO_PO", message: "No purchase order or contract found for this supplier" }
      : { status: "NOT_REQUIRED", message: "Supplier does not require a purchase order" };
  }
  if (!validAt(po, invoice.invoiceDate)) {
    return { status: "PO_NOT_VALID", poId: po.id, message: `${po.number} is closed or not valid on the invoice date` };
  }
  if (po.kind === "SUBSCRIPTION") {
    const variancePct = ((invoice.netCents - po.amountCents) / po.amountCents) * 100;
    const rounded = Math.round(variancePct * 10) / 10;
    if (variancePct > po.tolerancePct) {
      return {
        status: "PRICE_VARIANCE",
        poId: po.id,
        variancePct: rounded,
        message: `Invoice is ${rounded}% above the contract amount (tolerance ${po.tolerancePct}%)`,
      };
    }
    return { status: "MATCHED", poId: po.id, variancePct: rounded, message: `Matches contract ${po.number} (${rounded}%)` };
  }
  const remaining = po.amountCents - po.consumedCents;
  const allowed = Math.round(remaining * (1 + po.tolerancePct / 100));
  if (invoice.netCents > allowed) {
    return {
      status: "BUDGET_EXCEEDED",
      poId: po.id,
      message: `Invoice exceeds the remaining amount of ${po.number}`,
    };
  }
  return { status: "MATCHED", poId: po.id, message: `Within the remaining amount of ${po.number}` };
}

/** Picks the most plausible open PO of the supplier for an invoice. */
export function selectPo(invoice: { netCents: number; invoiceDate: string }, pos: PoForMatch[]): PoForMatch | null {
  const candidates = pos.filter((p) => validAt(p, invoice.invoiceDate));
  if (candidates.length === 0) return pos.find((p) => p.status === "OPEN") ?? null;
  return candidates.sort(
    (a, b) => Math.abs(a.amountCents - a.consumedCents - invoice.netCents) - Math.abs(b.amountCents - b.consumedCents - invoice.netCents),
  )[0];
}
