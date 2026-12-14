// How an institution's ERP can check a professional's monthly invoice: the
// header against its purchase order and contract, and every line against the
// hours it approved itself on the platform (a three-way match per worked day).

import type { ParsedInvoice } from "./ubl";
import type { InstitutionContext } from "../demo/monthly";
import { addDays, daysBetween, formatEur } from "./money";

export type Status = "PASS" | "WARN" | "FAIL";
export interface HeaderCheck { id: string; label: string; status: Status; message: string }
export interface LineCheck {
  line: string;
  shiftId: string | null;
  date: string | null;
  invoicedHours: number;
  approvedHours: number | null;
  amountCents: number;
  status: Status;
  message: string;
}

const NIGHT_FACTOR = 1.025;

export function checkMonthlyInvoice(inv: ParsedInvoice, ctx: InstitutionContext) {
  const header: HeaderCheck[] = [];
  const add = (id: string, label: string, status: Status, message: string) => header.push({ id, label, status, message });
  const po = ctx.purchaseOrders.find((p) => p.number === inv.orderReference);
  const linesTotal = inv.lines.reduce((s, l) => s + l.netCents, 0);

  add("customer", "Addressed to us", inv.customerKvk === ctx.kvk ? "PASS" : "FAIL",
    inv.customerKvk === ctx.kvk ? `${inv.customerName} (KvK ${inv.customerKvk})` : `Invoice is addressed to KvK ${inv.customerKvk ?? "unknown"}`);
  if (!po) add("po", "Purchase order", "FAIL", inv.orderReference ? `Unknown PO ${inv.orderReference}` : "No PO number on the invoice");
  else if (!po.open) add("po", "Purchase order", "FAIL", `${po.number} is closed`);
  else if (po.supplierKvk !== inv.supplierKvk) add("po", "Purchase order", "FAIL", `${po.number} belongs to another supplier`);
  else add("po", "Purchase order", "PASS", `${po.number}, supplier KvK ${inv.supplierKvk}`);
  if (po) {
    add("budget", "Budget left on PO", linesTotal <= po.remainingCents ? "PASS" : "FAIL",
      linesTotal <= po.remainingCents ? `Within the remaining ${formatEur(po.remainingCents)}` : "Exceeds the remaining PO amount");
    const cc = inv.accountingCost ?? inv.buyerReference;
    add("costcenter", "Cost center", cc === po.costCenter ? "PASS" : "WARN", cc ? `${cc}` : "No cost center given");
  }
  add("duplicate", "New invoice number", ctx.receivedInvoiceNumbers.includes(inv.invoiceNumber) ? "FAIL" : "PASS",
    ctx.receivedInvoiceNumbers.includes(inv.invoiceNumber) ? `${inv.invoiceNumber} was already received` : `${inv.invoiceNumber}`);
  add("totals", "Totals", Math.abs(linesTotal - inv.netCents) <= 1 && inv.netCents + inv.vatCents === inv.grossCents ? "PASS" : "FAIL",
    `${inv.lines.length} lines add up to ${formatEur(linesTotal)}`);
  const exempt = inv.lines.every((l) => l.vatCategory === "E") && inv.vatCents === 0;
  add("vat", "VAT", exempt && inv.exemptionReason ? "PASS" : exempt ? "FAIL" : "WARN",
    exempt ? (inv.exemptionReason ?? "Exempt, but the legal ground is missing") : "VAT charged: check the professional's VAT status");
  const periodOk = !!inv.periodStart && !!inv.periodEnd && inv.lines.every((l) => l.periodStart && l.periodStart >= inv.periodStart! && l.periodStart <= inv.periodEnd!);
  add("period", "Invoice period", periodOk ? "PASS" : "FAIL", periodOk ? `${inv.periodStart} to ${inv.periodEnd}, every line inside it` : "Lines fall outside the invoice period");
  const expectedDue = addDays(inv.invoiceDate, ctx.paymentTermDays);
  add("terms", "Payment term", inv.dueDate && Math.abs(daysBetween(expectedDue, inv.dueDate)) <= 1 ? "PASS" : "WARN",
    `Due ${inv.dueDate} (${ctx.paymentTermDays} days agreed)`);

  const seen = new Set<string>();
  const lines: LineCheck[] = inv.lines.map((l) => {
    const shiftId = l.itemId ?? null;
    const approved = ctx.approvedShifts.find((s) => s.shiftId === shiftId);
    const base = { line: l.id ?? "?", shiftId, date: l.periodStart ?? null, invoicedHours: l.quantity, amountCents: l.netCents };
    if (!shiftId || !approved) return { ...base, approvedHours: null, status: "FAIL" as Status, message: "No approved shift with this reference" };
    if (seen.has(shiftId) || ctx.alreadyInvoicedShiftIds.includes(shiftId)) return { ...base, approvedHours: approved.hours, status: "FAIL" as Status, message: "Shift invoiced twice" };
    seen.add(shiftId);
    if (approved.date !== l.periodStart) return { ...base, approvedHours: approved.hours, status: "FAIL" as Status, message: `Approved on ${approved.date}, invoiced for ${l.periodStart}` };
    if (Math.abs(approved.hours - l.quantity) > 0.001) {
      return { ...base, approvedHours: approved.hours, status: "FAIL" as Status, message: `${l.quantity.toLocaleString("nl-NL")} h invoiced, ${approved.hours.toLocaleString("nl-NL")} h approved` };
    }
    const expectedPrice = Math.round(approved.rateCents * (approved.night ? NIGHT_FACTOR : 1));
    if (l.unitPriceCents !== undefined && Math.abs(l.unitPriceCents - expectedPrice) > 1) {
      return { ...base, approvedHours: approved.hours, status: "FAIL" as Status, message: `Rate ${formatEur(l.unitPriceCents)} instead of the agreed ${formatEur(expectedPrice)}` };
    }
    return { ...base, approvedHours: approved.hours, status: "PASS" as Status, message: approved.night ? "Matches approved hours, night rate" : "Matches approved hours and rate" };
  });

  const failedLines = lines.filter((l) => l.status === "FAIL");
  const failedHeader = header.filter((h) => h.status === "FAIL");
  const disputedCents = failedLines.reduce((s, l) => s + l.amountCents, 0);
  return {
    header,
    lines,
    approvedCents: linesTotal - disputedCents,
    disputedCents,
    decision: failedHeader.length === 0 && failedLines.length === 0 ? ("READY" as const) : ("BLOCKED" as const),
  };
}
