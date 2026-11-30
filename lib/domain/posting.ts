// Double-entry postings generated from business events.

import { VAT_CODES, selfAssessedVat, type VatCode } from "./vat";

export const ACCOUNTS = {
  BANK: "1100",
  RECEIVABLES: "1300",
  INPUT_VAT: "1510",
  PAYABLES: "1600",
  OUTPUT_VAT: "1710",
  REVERSE_CHARGE_VAT: "1720",
  PLATFORM_FEE_REVENUE: "8000",
  BANK_FEES: "4400",
} as const;

export interface PostingLine {
  account: string;
  debitCents: number;
  creditCents: number;
  vatCode?: VatCode;
  vatBox?: string;
  vatBaseCents?: number;
  costCenter?: string | null;
}

const dr = (account: string, cents: number, extra: Partial<PostingLine> = {}): PostingLine => ({ account, debitCents: cents, creditCents: 0, ...extra });
const cr = (account: string, cents: number, extra: Partial<PostingLine> = {}): PostingLine => ({ account, debitCents: 0, creditCents: cents, ...extra });

export function isBalanced(lines: PostingLine[]): boolean {
  const d = lines.reduce((s, l) => s + l.debitCents, 0);
  const c = lines.reduce((s, l) => s + l.creditCents, 0);
  return d === c;
}

/** Supplier invoice: expense and input VAT against payables; reverse charge self-assessed. */
export function postApInvoice(invoice: {
  grossCents: number;
  lines: { netCents: number; vatCents: number; vatCode: VatCode; glAccount: string; costCenter: string | null }[];
}): PostingLine[] {
  const out: PostingLine[] = [];
  for (const l of invoice.lines) {
    const info = VAT_CODES[l.vatCode];
    out.push(dr(l.glAccount, l.netCents, { costCenter: l.costCenter }));
    if (l.vatCents > 0) out.push(dr(ACCOUNTS.INPUT_VAT, l.vatCents, { vatCode: l.vatCode, vatBox: info.deductibleBox ?? undefined, vatBaseCents: l.netCents }));
    const self = selfAssessedVat(l.netCents, l.vatCode);
    if (self > 0) {
      out.push(dr(ACCOUNTS.INPUT_VAT, self, { vatCode: l.vatCode, vatBox: "5b", vatBaseCents: l.netCents }));
      out.push(cr(ACCOUNTS.REVERSE_CHARGE_VAT, self, { vatCode: l.vatCode, vatBox: info.dueBox ?? undefined, vatBaseCents: l.netCents }));
    }
  }
  out.push(cr(ACCOUNTS.PAYABLES, invoice.grossCents));
  return out;
}

export function postApPayment(amountCents: number): PostingLine[] {
  return [dr(ACCOUNTS.PAYABLES, amountCents), cr(ACCOUNTS.BANK, amountCents)];
}

/** CaredIn platform-fee invoice to an institution (21% VAT, box 1a). */
export function postArInvoice(inv: { netCents: number; vatCents: number; grossCents: number }): PostingLine[] {
  return [
    dr(ACCOUNTS.RECEIVABLES, inv.grossCents),
    cr(ACCOUNTS.PLATFORM_FEE_REVENUE, inv.netCents),
    cr(ACCOUNTS.OUTPUT_VAT, inv.vatCents, { vatCode: "NL21", vatBox: "1a", vatBaseCents: inv.netCents }),
  ];
}

export function postArReceipt(amountCents: number): PostingLine[] {
  return [dr(ACCOUNTS.BANK, amountCents), cr(ACCOUNTS.RECEIVABLES, amountCents)];
}

export function postBankFee(amountCents: number): PostingLine[] {
  return [dr(ACCOUNTS.BANK_FEES, amountCents), cr(ACCOUNTS.BANK, amountCents)];
}
