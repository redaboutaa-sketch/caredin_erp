// Automated controls run on every incoming supplier invoice. A FAIL sends the
// invoice to the exception queue; a WARN forces a human approval.

import type { DuplicateResult } from "./duplicates";
import type { MatchResult } from "./matching";
import { VAT_CODES, EU_COUNTRIES, type VatCode } from "./vat";
import { isValidIban } from "./iban";

export type CheckStatus = "PASS" | "WARN" | "FAIL";

export interface Check {
  id: string;
  label: string;
  status: CheckStatus;
  message: string;
}

export interface CheckInput {
  vendor: { name: string; country: string; iban: string | null; ibanVerified: boolean; paymentMethod: string } | null;
  netCents: number;
  vatCents: number;
  grossCents: number;
  lines: { netCents: number; vatCents: number; vatCode: VatCode; glAccount: string | null; costCenter: string | null }[];
  invoiceDate: string;
  dueDate: string;
  today: string;
  duplicate: DuplicateResult;
  match: MatchResult;
}

export function runChecks(input: CheckInput): Check[] {
  const checks: Check[] = [];
  const add = (id: string, label: string, status: CheckStatus, message: string) =>
    checks.push({ id, label, status, message });

  if (!input.vendor) add("vendor", "Supplier", "FAIL", "Supplier not found in the supplier master data");
  else add("vendor", "Supplier", "PASS", input.vendor.name);

  if (input.vendor && input.vendor.paymentMethod === "TRANSFER") {
    if (!input.vendor.iban || !isValidIban(input.vendor.iban)) add("iban", "Bank account", "FAIL", "Missing or invalid IBAN");
    else if (!input.vendor.ibanVerified) add("iban", "Bank account", "FAIL", "IBAN changed recently and is not verified (fraud check)");
    else add("iban", "Bank account", "PASS", "IBAN valid and verified");
  }

  if (input.duplicate.level === "HARD") add("duplicate", "Duplicate", "FAIL", input.duplicate.reason ?? "Duplicate");
  else if (input.duplicate.level === "SUSPECTED") add("duplicate", "Duplicate", "WARN", input.duplicate.reason ?? "Possible duplicate");
  else add("duplicate", "Duplicate", "PASS", "No duplicate found");

  const linesNet = input.lines.reduce((s, l) => s + l.netCents, 0);
  const linesVat = input.lines.reduce((s, l) => s + l.vatCents, 0);
  if (Math.abs(linesNet - input.netCents) > 1 || Math.abs(input.netCents + input.vatCents - input.grossCents) > 1) {
    add("totals", "Totals", "FAIL", "Lines, net, VAT and gross amounts do not add up");
  } else add("totals", "Totals", "PASS", "Lines and totals add up");

  const expectedVat = input.lines.reduce((s, l) => s + Math.round((l.netCents * VAT_CODES[l.vatCode].rate) / 100), 0);
  if (Math.abs(expectedVat - input.vatCents) > input.lines.length || Math.abs(linesVat - input.vatCents) > input.lines.length) {
    add("vat", "VAT", "FAIL", `VAT on the invoice (${input.vatCents / 100}) differs from the expected ${expectedVat / 100}`);
  } else if (input.vendor) {
    const foreign = input.vendor.country.toUpperCase() !== "NL";
    const reverse = input.lines.every((l) => l.vatCode === "EU_RC" || l.vatCode === "NONEU_RC" || l.vatCode === "EXEMPT");
    if (foreign && input.vatCents > 0) {
      const where = EU_COUNTRIES.has(input.vendor.country.toUpperCase()) ? "EU" : "non-EU";
      add("vat", "VAT", "WARN", `Foreign (${where}) supplier charged VAT: reverse charge expected`);
    } else if (foreign && !reverse) add("vat", "VAT", "WARN", "Foreign supplier: use a reverse-charge VAT code");
    else add("vat", "VAT", "PASS", foreign ? "Reverse charge applied" : "VAT rate consistent");
  }

  const uncoded = input.lines.filter((l) => !l.glAccount || !l.costCenter).length;
  if (uncoded > 0) add("coding", "Coding", "FAIL", `${uncoded} line(s) without ledger account or cost center`);
  else add("coding", "Coding", "PASS", "All lines coded");

  const m = input.match;
  const matchStatus: CheckStatus =
    m.status === "MATCHED" || m.status === "NOT_REQUIRED" ? "PASS" : m.status === "PRICE_VARIANCE" ? "WARN" : "FAIL";
  add("match", "PO / contract match", matchStatus, m.message);

  if (input.dueDate < input.invoiceDate) add("dates", "Dates", "FAIL", "Due date before invoice date");
  else if (input.invoiceDate > input.today) add("dates", "Dates", "WARN", "Invoice date in the future");
  else add("dates", "Dates", "PASS", `Due ${input.dueDate}`);

  return checks;
}

export function worstStatus(checks: Check[]): CheckStatus {
  if (checks.some((c) => c.status === "FAIL")) return "FAIL";
  if (checks.some((c) => c.status === "WARN")) return "WARN";
  return "PASS";
}
